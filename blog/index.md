---
layout: default
title: Blog
---
<h1>Latest posts</h1>
{% for post in site.posts %}{% if post.lang == nil or post.lang == "en" %}
<h2><a href="{{ post.url }}">{{ post.title }}</a></h2>
<p>{{ post.description }}</p>
{% endif %}{% endfor %}
