# tools/publish.py : queued Telegram post -> blog page + ready-to-post texts on Telegram
import datetime, glob, html, json, os, re, subprocess, time
import requests

SITE = "https://app.vastmywealth.com"
APPLY = SITE + "/apply.html"
E = os.environ.get
esc = html.escape

def run(*c):
    subprocess.run(c, check=True)

def ok(r):
    if not r.ok:
        raise RuntimeError(r.text[:250])
    return r

def page(title, desc, url, body, image="", ld=None):
    og = f'<meta property="og:image" content="{image}">' if image else ""
    js = f'<script type="application/ld+json">{json.dumps(ld).replace("<", chr(92) + "u003c")}</script>' if ld else ""
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)} | VastMyWealth</title><meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{url}"><meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}"><meta property="og:url" content="{url}">{og}{js}
<style>:root{{color-scheme:light dark}}body{{font:17px/1.6 Arial,sans-serif;max-width:720px;margin:auto;padding:20px}}
img{{max-width:100%;border-radius:10px}}a{{color:#3b82f6}}.cta{{display:inline-block;background:#0a3cb5;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none}}</style></head>
<body><p><a href="{SITE}/">VastMyWealth</a> &rsaquo; <a href="{SITE}/blog/">Blog</a></p>{body}
<p><a class="cta" href="{APPLY}">Check your loan eligibility</a></p>
<p><small>Vast Wealth Advisors Pvt Ltd. We are a lead generation platform connecting users with RBI-registered lenders.</small></p></body></html>"""

def build_blog(job):
    lines = job["text"].strip().split("\n")
    title = lines[0].strip()[:100] or "VastMyWealth update"
    rest = "\n".join(lines[1:]).strip()
    tags = re.findall(r"#\w+", job["text"]) or ["#VastMyWealth", "#Loans", "#Mumbai"]
    plain = "\n".join(l for l in rest.split("\n") if not re.fullmatch(r"\s*(#\w+\s*)+", l)).strip()
    slug = (re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:60] or "post") + "-" + job["id"]
    url, image, video = f"{SITE}/blog/{slug}/", "", ""
    os.makedirs(f"blog/{slug}", exist_ok=True)
    if job.get("image"):
        os.makedirs("blog/img", exist_ok=True)
        jpg, video = f"blog/img/{slug}.jpg", f"/tmp/{slug}.mp4"
        fit = "scale={0}:{1}:force_original_aspect_ratio=decrease,pad={0}:{1}:(ow-iw)/2:(oh-ih)/2:white"
        run("ffmpeg", "-y", "-i", job["image"], "-vf", fit.format(1080, 1080), "-frames:v", "1", jpg)
        run("ffmpeg", "-y", "-loop", "1", "-i", job["image"], "-f", "lavfi", "-i", "anullsrc", "-t", "15",
            "-vf", fit.format(1920, 1080), "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", video)
        image = f"{SITE}/{jpg}"
    desc = " ".join(plain.split())[:155] or title
    today = datetime.date.today().isoformat()
    body = f"<h1>{esc(title)}</h1><p><small>{today}</small></p>"
    if image:
        body += f'<img src="{image}" alt="{esc(title)}">'
    body += "".join("<p>" + esc(p).replace("\n", "<br>") + "</p>" for p in plain.split("\n\n") if p)
    ld = {"@context": "https://schema.org", "@type": "BlogPosting", "headline": title, "datePublished": today,
          "mainEntityOfPage": url, "publisher": {"@type": "Organization", "name": "VastMyWealth"}}
    if image:
        ld["image"] = image
    open(f"blog/{slug}/index.html", "w").write(page(title, desc, url, body, image, ld))

    posts = json.load(open("blog/posts.json")) if os.path.exists("blog/posts.json") else []
    posts.insert(0, {"title": title, "url": url, "date": today, "desc": desc})
    json.dump(posts, open("blog/posts.json", "w"), indent=1)
    items = "".join(f'<h2><a href="{p["url"]}">{esc(p["title"])}</a></h2><p>{esc(p["desc"])}</p>' for p in posts)
    open("blog/index.html", "w").write(page("Loan guides and updates", "Guides on personal, business and home loans from VastMyWealth.",
                                            SITE + "/blog/", "<h1>Loan guides and updates</h1>" + items))
    locs = "".join(f"<url><loc>{p['url']}</loc><lastmod>{p['date']}</lastmod></url>" for p in posts)
    open("blog/sitemap.xml", "w").write('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + locs + "</urlset>")
    line = f"Sitemap: {SITE}/blog/sitemap.xml"
    robots = open("robots.txt").read() if os.path.exists("robots.txt") else "User-agent: *\nAllow: /\n"
    if line not in robots:
        open("robots.txt", "w").write(robots.rstrip() + "\n" + line + "\n")
    caption = f"{title}\n\n{plain}\n\nRead: {url}\nApply: {APPLY}\n\n{' '.join(dict.fromkeys(tags))}"
    return {"id": job["id"], "title": title, "url": url, "image": image, "video": video, "caption": caption, "tags": tags, "text": plain}

def publish_site():
    run("git", "add", "-A", "blog", "social-queue", "robots.txt")
    run("git", "commit", "-m", "Publish blog post")
    run("git", "pull", "--rebase")
    run("git", "push")
    requests.post(f"https://api.github.com/repos/{E('GITHUB_REPOSITORY')}/pages/builds",
                  headers={"Authorization": "Bearer " + E("GH_TOKEN")}, timeout=30)

def wait_live(url):
    for _ in range(40):
        if requests.get(url, timeout=30).ok:
            return
        time.sleep(15)
    raise RuntimeError("Not live after 10 minutes: " + url)

def tg(method, **kw):
    ok(requests.post(f"https://api.telegram.org/bot{E('TELEGRAM_TOKEN')}/{method}", timeout=120, **kw))

def captions(p):
    head = f"{p['title']}\n\n{p['text']}".strip()
    link = f"Website: {SITE}\nRead more: {p['url']}\nCall: 9594592020 | WhatsApp: 9405088782"
    mine = " ".join(dict.fromkeys(p["tags"]))
    def cap(extra):
        return " ".join(dict.fromkeys((mine + " " + extra).split()))
    return {
        "FACEBOOK": f"{head}\n\n{link}\n\n{cap('#VastMyWealth #Loans #Mumbai')}",
        "INSTAGRAM (also put the website in your bio)": f"{head}\n\n{link}\n\n{cap('#VastMyWealth #HomeLoan #PersonalLoan #BusinessLoan #LoanAgainstProperty #Mumbai #MumbaiBusiness #FinanceTips #MSMEIndia #DSAPartner')}",
        "LINKEDIN": f"{head}\n\n{link}\n\n{cap('#VastMyWealth #BusinessLoan #MSME #Lending #Fintech')}",
        "X": f"{p['title'][:120]}\n{p['url']}\n{SITE}\n#VastMyWealth #Loans",
        "YOUTUBE title": p["title"],
        "YOUTUBE description": f"{head}\n\n{link}\n\n#VastMyWealth #Loans #HomeLoan",
    }

def report(p):
    chat = E("TELEGRAM_CHAT_ID")
    tg("sendMessage", json={"chat_id": chat, "text": f"Blog published: {p['url']}\nCopy and post the texts below."})
    if p["video"]:
        with open(p["video"], "rb") as f:
            tg("sendVideo", data={"chat_id": chat, "caption": "Video for YouTube"}, files={"video": f})
    for name, text in captions(p).items():
        tg("sendMessage", json={"chat_id": chat, "text": name})
        tg("sendMessage", json={"chat_id": chat, "text": text[:4000], "disable_web_page_preview": True})
    if E("MS_URL"):
        requests.post(E("MS_URL"), data=json.dumps({"secret": E("MS_SECRET"), "action": "content_log", "id": p["id"],
                      "title": p["title"], "platforms": "manual", "blog": p["url"], "image": p["image"], "text": p["text"]}), timeout=60)

def main():
    done = []
    for f in sorted(glob.glob("social-queue/*.json")):
        job = json.load(open(f))
        done.append(build_blog(job))
        os.remove(f)
        if job.get("image"):
            os.remove(job["image"])
    if not done:
        return
    publish_site()  # queue is emptied first, so a re-run never posts twice
    for p in done:
        wait_live(p["image"] or p["url"])
        report(p)

if __name__ == "__main__":
    main()
