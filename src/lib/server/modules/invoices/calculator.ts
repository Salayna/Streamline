const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface CalculatorOption {
	title: string;
	/** Price in cents. */
	cents: number;
}

/** One self-contained page: tick the parts of the project you want and see the total. */
export function quoteCalculatorHtml(
	projectName: string,
	currency: string,
	options: CalculatorOption[]
): string {
	const data = JSON.stringify(options).replace(/</g, '\\u003c');
	return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(projectName)} quote</title>
<style>
body{font:15px system-ui,sans-serif;margin:0;padding:24px;background:#fff;color:#16241c;max-width:560px}
h1{font-size:20px;margin:0 0 4px}p{color:#667068;margin:0 0 16px}
label{display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #e3e8e4;cursor:pointer}
label span:first-of-type{flex:1}.price{font-variant-numeric:tabular-nums;color:#667068}
.total{display:flex;justify-content:space-between;border-top:2px solid #16241c;padding-top:12px;margin-top:4px;font-weight:600;font-size:17px}
</style></head><body>
<h1>${escape(projectName)}</h1><p>Choose what you want. The total updates as you go.</p>
<div id="list"></div><div class="total"><span>Total</span><span id="total"></span></div>
<script>
const options = ${data};
const fmt = (c) => new Intl.NumberFormat(undefined, { style: 'currency', currency: ${JSON.stringify(currency)} }).format(c / 100);
const list = document.getElementById('list'), total = document.getElementById('total');
const chosen = new Set(options.map((_, i) => i));
function render() {
  total.textContent = fmt([...chosen].reduce((sum, i) => sum + options[i].cents, 0));
}
options.forEach((option, i) => {
  const row = document.createElement('label');
  const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
  const name = document.createElement('span'); name.textContent = option.title;
  const price = document.createElement('span'); price.className = 'price'; price.textContent = fmt(option.cents);
  box.onchange = () => { box.checked ? chosen.add(i) : chosen.delete(i); render(); };
  row.append(box, name, price); list.append(row);
});
render();
</script></body></html>`;
}
