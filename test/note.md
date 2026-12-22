---
title: Everything the plugin adds
lang: en
---

Inline math $e^{i\pi} + 1 = 0$ next to a price of \$5.
A second line kept by hard breaks, with ==a highlight==.

$$
\begin{aligned}
\int_0^1 x^2 \, dx &= \frac{1}{3} \\
\sum_{n=1}^{\infty} \frac{1}{n^2} &= \frac{\pi^2}{6}
\end{aligned}
$$

The value of $f$(x) and $x$.y is text beside math.

> [!warning] **Mind** *this*
> A callout with a list:
>
> - one
> - two
>
> > [!tip]
> > Nested, with $a^2 + b^2 = c^2$.

- [ ] open task
- [x] finished task
  - nested item

![A square|60](a.svg)

| Column | Value |
| --- | --- |
| math | $\alpha$ |
| code | `x = 1` |

```mermaid
graph LR
  Note --> Typst --> PDF
```
