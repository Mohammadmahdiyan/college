/**
 * Lazy mounting for collapsible blocks (accordion items and `:::collapse` spoilers).
 *
 * Their panel content is rendered only after the first open, so a long article does not pay
 * the DOM / MathJax / quizzes cost of every closed section up front — a closed section is just
 * its header bar. Deep links still work: a search `?find=` jump, a heading hash or a video
 * link whose target sits inside a not-yet-mounted block dispatches {@link LAZY_MOUNT_EVENT} to
 * every pending block, which mounts its content (still closed); the existing reveal helpers
 * (`revealRange`, `openAccordionAncestors`, `openAncestors`) then open the one hiding the target.
 *
 * A block that has not mounted yet carries `data-lazy-unmounted`; the attribute is dropped as
 * soon as its content is in the DOM (on first open, or on an explicit reveal).
 */

/** Dispatched on a `[data-lazy-unmounted]` element to ask it to mount its panel content now. */
export const LAZY_MOUNT_EVENT = 'article-lazy-mount'

/** Selector for collapsible blocks whose panel content has not mounted yet. */
export const LAZY_UNMOUNTED_SELECTOR = '[data-lazy-unmounted]'

/** Whether any lazy block under `root` is still waiting for its first mount. */
export function hasUnmountedLazy(root: Element): boolean {
  return root.querySelector(LAZY_UNMOUNTED_SELECTOR) !== null
}

/**
 * Mounts every not-yet-mounted lazy block under `root` (nested blocks appear only after their
 * parent mounts, so callers that retry — find-in-page, hash/video observers — reveal layer by
 * layer). Returns true when at least one block was told to mount.
 */
export function revealUnmountedLazy(root: Element): boolean {
  const pending = root.querySelectorAll(LAZY_UNMOUNTED_SELECTOR)
  if (pending.length === 0) return false
  pending.forEach((element) => element.dispatchEvent(new CustomEvent(LAZY_MOUNT_EVENT)))
  return true
}

/** Clicks the trigger of every closed accordion item hiding `element`, so the element can be seen. */
export function openAccordionAncestors(element: Element): boolean {
  let opened = false
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (node.classList.contains('accordion-item') && node.getAttribute('data-open') === 'false') {
      node.querySelector<HTMLButtonElement>('.accordion-trigger')?.click()
      opened = true
    }
  }
  return opened
}
