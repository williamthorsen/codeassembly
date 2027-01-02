---
recordType: assertion
title: Prettier reflows Markdown tables
created: 2026-12-01
updated: 2026-12-02
tags: [formatting]
supersedes: content/assertions/tooling/Old table note.md
sources: ["https://prettier.io/docs/options", "[[source-ad730fed3ecfb32e23026a55]]"]
---

Prettier aligns every column, as [[Prettier wraps prose at 120 columns#Configuration]] configures, unlike
[[Prettier wraps prose at 120 columns|the wrapping rule]]. The [[Idea for tables]] note proposes another layout.

See [the wrapping note](<./Prettier wraps prose at 120 columns.md>) and
[wrapping](Prettier%20wraps%20prose%20at%20120%20columns.md).

![[table.png]]

| Option       | Set by                                                        |
| ------------ | ------------------------------------------------------------- |
| `printWidth` | `.editorconfig` (see [[Prettier wraps prose at 120 columns]]) |

A shell test such as `[[ -z "$x" ]]` is not a link, and neither is this one:

```bash
[[ -n "$y" ]] && echo set
```
