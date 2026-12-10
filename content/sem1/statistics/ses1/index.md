---
tags: [آمار و احتمال, نمادها, جلسه نمونه]
---

# جلسه ۱ آمار و احتمال — راهنمای نمادها

این جلسه نمونه نمادهای **آمار و احتمال (پیش‌نیاز دانشگاهی)** را نشان می‌دهد: شمارش، احتمال، متغیر تصادفی، توزیع‌ها و آمار توصیفی.

## شمارش

$$
n! = n(n-1)\cdots 1, \qquad P(n, k) = \frac{n!}{(n-k)!}, \qquad \binom{n}{k} = C(n, k) = \frac{n!}{k!\,(n-k)!}
$$

بسط دوجمله‌ای: $(a + b)^{n} = \sum_{k=0}^{n} \binom{n}{k} a^{k} b^{n-k}$.

## احتمال

$0 \leq P(A) \leq 1$، $P(\Omega) = 1$، $P(\varnothing) = 0$، $P(A^{c}) = 1 - P(A)$

$$
P(A \cup B) = P(A) + P(B) - P(A \cap B)
$$

احتمال شرطی و قضیه بیز:

$$
P(A \mid B) = \frac{P(A \cap B)}{P(B)}, \qquad P(A \mid B) = \frac{P(B \mid A)\,P(A)}{\sum_{i} P(B \mid A_{i})\,P(A_{i})}
$$

پیشامدهای مستقل: $P(A \cap B) = P(A)\,P(B)$.

## متغیر تصادفی

$$
\operatorname{E}[X] = \mu = \sum_{x} x\,p(x), \qquad \operatorname{E}[X] = \int_{-\infty}^{\infty} x f(x)\,dx
$$

$$
\operatorname{Var}(X) = \sigma^{2} = \operatorname{E}[X^{2}] - (\operatorname{E}[X])^{2}, \qquad \sigma = \sqrt{\operatorname{Var}(X)}
$$

$\operatorname{Cov}(X, Y) = \operatorname{E}[XY] - \operatorname{E}[X]\operatorname{E}[Y]$ و ضریب همبستگی $\rho = \frac{\operatorname{Cov}(X, Y)}{\sigma_{X}\sigma_{Y}}$.

## توزیع‌ها

دوجمله‌ای $X \sim \operatorname{Bin}(n, p)$:

$$
P(X = k) = \binom{n}{k} p^{k} (1 - p)^{n-k}
$$

پواسون با پارامتر $\lambda$: $P(X = k) = \frac{e^{-\lambda}\lambda^{k}}{k!}$.

نرمال $X \sim N(\mu, \sigma^{2})$:

$$
f(x) = \frac{1}{\sigma\sqrt{2\pi}}\, e^{-\frac{(x - \mu)^{2}}{2\sigma^{2}}}, \qquad Z = \frac{X - \mu}{\sigma}
$$

## آمار توصیفی

$$
\bar{x} = \frac{1}{n}\sum_{i=1}^{n} x_{i}, \qquad s^{2} = \frac{1}{n-1}\sum_{i=1}^{n} (x_{i} - \bar{x})^{2}
$$

برآوردگر: $\hat{p}$، $\hat{\mu}$؛ فرض‌ها: $H_{0}$ و $H_{1}$؛ سطح معنی‌داری $\alpha$؛ آماره $\chi^{2}$.

## چطور فرمول بنویسیم؟

در ویرایشگر مقاله، گروه **فرمول** را باز کنید. دسته **آمار و احتمال** دکمه‌های $P(A \mid B)$، $\binom{n}{k}$، $\bar{x}$، $\operatorname{E}[X]$، $\operatorname{Var}(X)$، $\sim$ و $N(\mu, \sigma^{2})$ را دارد. برای مجموع از دکمه سیگما در دسته «حسابان» استفاده کنید.
