/**
 * Prints a solution, which is also how it is saved as a PDF: every browser's
 * print window offers that. It goes into a page of its own, so the workbench's
 * styles and scroll areas have no say in how it comes out on paper.
 */
import type { WorkedSolution } from '../worked/solutions'

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const row = (cells: string[], tag: 'th' | 'td') =>
  `<tr>${cells.map((cell) => `<${tag}>${escape(cell)}</${tag}>`).join('')}</tr>`

/** `figures[i]` is the SVG beside step i, or null. Labels inside it are already escaped. */
export const solutionHtml = (
  title: string,
  solution: WorkedSolution,
  main: string,
  figures: (string | null)[],
): string => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(title)}</title><style>
@page{margin:18mm}
body{font:11pt/1.5 Georgia,'Times New Roman',serif;color:#111;margin:0}
h1{font-size:18pt;line-height:1.2;margin:0 0 4pt}
h2{font-size:12pt;margin:16pt 0 4pt}
p{margin:0 0 6pt}
section{break-inside:avoid-page}
.answer{font-weight:bold}
figure{margin:8pt 0;break-inside:avoid}
figure svg{display:block;width:auto;max-width:100%;height:auto;max-height:65mm}
table{border-collapse:collapse;font-size:9.5pt;margin:6pt 0}
th,td{border:.5pt solid #888;padding:2pt 6pt;text-align:left;vertical-align:top}
thead{display:table-header-group}tr{break-inside:avoid}
footer{margin-top:18pt;font-size:8.5pt;color:#555}
</style></head><body>
<h1>${escape(title)}</h1><p>${escape(solution.question)}</p><figure>${main}</figure>
<p class="answer">${escape(solution.answer)}</p>
${solution.steps
  .map(
    (step, i) => `<section><h2>${i + 1}. ${escape(step.title)}</h2><p>${escape(step.text)}</p>${
      step.table
        ? `<table><thead>${row(step.table.head, 'th')}</thead><tbody>${step.table.rows.map((r) => row(r, 'td')).join('')}</tbody></table>`
        : ''
    }${figures[i] ? `<figure>${figures[i]}</figure>` : ''}</section>`,
  )
  .join('')}
<footer>Worked out by Graphualize, graphualize.app</footer></body></html>`

export const printHtml = (html: string): void => {
  const previous = document.activeElement as HTMLElement | null
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  frame.onload = () => {
    const view = frame.contentWindow
    if (!view) return
    view.addEventListener('afterprint', () => frame.remove())
    view.focus()
    view.print()
    // The keyboard goes back to the page, or Escape would be typed into the frame.
    window.focus()
    previous?.focus()
  }
  frame.srcdoc = html
  document.body.append(frame)
}
