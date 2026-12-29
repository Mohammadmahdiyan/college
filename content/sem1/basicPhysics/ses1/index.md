---
tags: [فیزیک ۱, نمادها, جلسه نمونه]
---

# جلسه ۱ فیزیک ۱ — راهنمای نمادها

این جلسه نمونه نمادهای **فیزیک ۱** را نشان می‌دهد: بردار، سینماتیک، دینامیک، کار و انرژی، تکانه، حرکت دورانی، نوسان و واحدها.

## بردارها

$\vec{A} = A_{x}\hat{i} + A_{y}\hat{j} + A_{z}\hat{k}$ و اندازه آن $|\vec{A}| = \sqrt{A_{x}^{2} + A_{y}^{2} + A_{z}^{2}}$.

$$
\vec{A} \cdot \vec{B} = AB\cos\theta, \qquad |\vec{A} \times \vec{B}| = AB\sin\theta
$$

$$
\vec{A} \times \vec{B} = \begin{vmatrix} \hat{i} & \hat{j} & \hat{k} \\ A_{x} & A_{y} & A_{z} \\ B_{x} & B_{y} & B_{z} \end{vmatrix}
$$

## سینماتیک

$$
\vec{v} = \frac{d\vec{r}}{dt} = \dot{\vec{r}}, \qquad \vec{a} = \frac{d\vec{v}}{dt} = \ddot{\vec{r}}
$$

$$
x = x_{0} + v_{0}t + \frac{1}{2}at^{2}, \qquad v^{2} = v_{0}^{2} + 2a\,\Delta x
$$

## دینامیک (قوانین نیوتن)

$$
\sum \vec{F} = m\vec{a}, \qquad f_{k} = \mu_{k} N, \qquad f_{s} \leq \mu_{s} N, \qquad W = mg
$$

گرانش: $F = G\frac{m_{1}m_{2}}{r^{2}}$ با $G \approx 6.67 \times 10^{-11} \, \text{N·m}^{2}/\text{kg}^{2}$.

## کار، انرژی و توان

$$
W = \int_{x_{1}}^{x_{2}} \vec{F} \cdot d\vec{r}, \qquad K = \frac{1}{2}mv^{2}, \qquad U = mgh, \qquad U_{s} = \frac{1}{2}kx^{2}
$$

$$
\Delta K = W_{\text{net}}, \qquad P = \frac{dW}{dt} = \vec{F} \cdot \vec{v}
$$

## تکانه و برخورد

$$
\vec{p} = m\vec{v}, \qquad \vec{J} = \int \vec{F} \, dt = \Delta\vec{p}, \qquad \vec{r}_{\text{cm}} = \frac{1}{M}\sum_{i} m_{i}\vec{r}_{i}
$$

## حرکت دورانی

$$
\omega = \frac{d\theta}{dt}, \qquad \alpha = \frac{d\omega}{dt}, \qquad v = r\omega, \qquad a_{c} = \frac{v^{2}}{r} = r\omega^{2}
$$

$$
\vec{\tau} = \vec{r} \times \vec{F}, \qquad \tau = I\alpha, \qquad I = \sum m_{i}r_{i}^{2}, \qquad \vec{L} = I\vec{\omega}
$$

## نوسان

$$
x(t) = A\cos(\omega t + \varphi), \qquad \omega = \sqrt{\frac{k}{m}}, \qquad T = 2\pi\sqrt{\frac{L}{g}}
$$

## عملگرهای برداری

گرادیان $\nabla f$، دیورژانس $\nabla \cdot \vec{F}$، کرل $\nabla \times \vec{F}$ و رابطه نیروی پایستار $\vec{F} = -\nabla U$.

## واحدها و نماد علمی

$c = 3 \times 10^{8} \, \text{m/s}$، $g = 9.8 \, \text{m/s}^{2}$، $1 \, \text{\AA} = 10^{-10} \, \text{m}$، $\mu\text{m}$، $\Omega$، $\hbar$، $\varepsilon_{0}$

## چطور فرمول بنویسیم؟

در ویرایشگر مقاله، گروه **فرمول** را باز کنید و «فرمول داخل خط» یا «فرمول جدا» را بزنید. دسته **فیزیک** نمادهایی مثل $\vec{F}$، $\dot{x}$، $\Delta$، $\omega$، $\nabla$ و واحدها را دارد و دسته **ماتریس و بردار** بردار یکه، ضرب داخلی و خارجی و دترمینان را. واحدها را با `\text{m/s}` بنویسید تا ایتالیک نشوند.
