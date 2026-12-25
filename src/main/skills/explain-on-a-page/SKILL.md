---
name: explain-on-a-page
description: How to put something the user should read, compare or decide on a web page inside a ForeLens project - an explanation, a comparison, a flow, a plan, the result of a check - with pictures, video and sound in it, that they can pin notes on. Use it whenever what you have to tell the user is more than a few sentences of chat, before you would write a Markdown file, a table of findings or a report, and when they pin a note on such a page.
---

# Explain on a page

The user makes a film and reads you between two other things. A page is worth it when seeing it takes less effort than reading it: the picture beside the words about it, two versions next to each other, a flow drawn as a flow.

## What goes where

- One or two sentences: the chat.
- One picture, one clip, one sound: link the file itself. ForeLens opens it, and notes can be pinned on it.
- The original, the script, the film's plan, the shots: their own places in ForeLens, through the tools for them.
- A file the user gave: as they gave it, never rewritten.
- An explanation, a comparison, a flow, a way to do something, what a check found: a page.
- Data, logs, frame-by-frame records: for you alone. What the user has to know of them goes on the page, in words.

## What it says

1. **The conclusion**, first, in a sentence or two they could act on without reading further.
2. **What they should look at or decide**, if anything, in the box made for it. Nothing to decide: leave the box out.
3. **What it rests on**, as far as it helps them see it for themselves. Show it rather than describe it: the frame, the clip, the sound.

What you did to find it out, which tools you used, what you ruled out and how thorough you were stays off the page. So do file names, ids and frame numbers: say which scene, which shot, which second. Write in the user's language, and shorter than your first draft.

## How it is made

A file `pages/<name>.html` in the project folder, named in the user's language after what it is about, since ForeLens shows that name above the page as its title: the page itself begins with the conclusion, without an `<h1>` that says the name again. One subject, one page.

Plain HTML. ForeLens gives every page its type, colours and spacing, light and dark, so write no style for those; add a `<style>` or a `<script>` only for something this page alone needs to show, and take colours from `var(--color-on-paper)`, `var(--color-on-surface-muted)`, `var(--color-primary)`, `var(--color-border)`, `var(--color-surface-panel)`. No library, no font and nothing else from the network: it would not load. Pictures, videos and sounds of the project are named from its root, such as `/generated/cup.png`; give a video and a sound `controls`.

These are ready to use; plain headings, paragraphs, lists, tables, `<figure>` and `<details>` have their look too:

```html
<p class="lead">用第二版：眼神更疲惫，围裙和剧本写的一样。</p>
<div class="ask"><h3>请你看</h3><p>第二版的头发是不是太整齐。</p></div>

<!-- side by side; what is compared can also be a <section> of words -->
<div class="compare">
  <figure><img src="/generated/a.png"><figcaption><b>第一版</b> 太年轻</figcaption></figure>
  <figure><img src="/generated/b.png"><figcaption><b>第二版</b> <span class="tag good">推荐</span></figcaption></figure>
</div>

<!-- many pictures -->
<div class="gallery"><figure><img src="…"><figcaption>…</figcaption></figure></div>

<!-- steps in order; class="now" on the one that is going on -->
<ol class="flow"><li><b>剧本</b>已定</li><li class="now"><b>白模</b>第二场在做</li><li><b>样片</b></li></ol>

<!-- what happens when -->
<ol class="timeline"><li><time>0:00–0:04</time><b>推门</b>小哥抖掉肩上的雪。</li></ol>

<!-- what turns into what, and why -->
<ol class="states"><li><b>样片</b><span>你认可以后</span><b>高清成片</b></li></ol>

<div class="numbers"><div><b>4</b>场戏</div><div><b>33 秒</b>全片</div></div>
<span class="tag good">好</span> <span class="tag bad">要改</span> <span class="tag wait">等你定</span>
```

A comparison keeps the same thing in the same place on every side. A drawing the layouts do not cover, such as a floor plan or a path, is an inline `<svg>` with words as `<text>`.

## Before you link it

Call `photograph_page` and look at the picture as the user would: is the conclusion there at a glance, is every picture loaded, is anything cut off, too small or longer than it needs to be? Mend it, then link the page in your reply with one sentence on what it says.

## When a note comes back

The user selects words, points at a place in a picture or stops a video at a moment; `page` in the note's place is the page they were on. Do what the note asks for, then bring **the same page** up to date, in the same file, so that what they had open shows how it stands now. A new version of a picture takes the old one's place on the page, or stands beside it when they want to compare.
