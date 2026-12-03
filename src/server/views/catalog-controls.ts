import { e } from '../lib/util';

export interface CatalogControlsState {
  basePath: string;
  query: Record<string, string>;
}

const option = (name: string, label: string, values: [string, string][], q: Record<string, string>) =>
  `<fieldset class="f-group"><legend>${e(label)}</legend>${values.map(([value, text]) => `<label class="f-opt"><input type="radio" name="${e(name)}" value="${e(value)}" ${q[name] === value || (!q[name] && !value) ? 'checked' : ''}><span>${e(text)}</span></label>`).join('')}</fieldset>`;

/** Filter form kept separate so the shared page template can evolve independently. */
export function catalogControls(st: CatalogControlsState): string {
  const q = st.query;
  return `<form class="filters" method="get" action="${e(st.basePath)}" data-filters>
    ${q.q ? `<input type="hidden" name="q" value="${e(q.q)}">` : ''}
    ${option('sort', 'Sort by', [['new', 'Newest'], ['popular', 'Bestselling'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['discount', 'Biggest discount']], q)}
    <fieldset class="f-group"><legend>Price range</legend><div class="price-range"><label><span>Min ₹</span><input type="number" name="min" min="0" max="10000000" step="1" inputmode="numeric" value="${e(q.min ?? '')}" placeholder="Any"></label><label><span>Max ₹</span><input type="number" name="max" min="0" max="10000000" step="1" inputmode="numeric" value="${e(q.max ?? '')}" placeholder="Any"></label></div></fieldset>
    <fieldset class="f-group"><legend>Material</legend><label class="f-text"><span class="sr-only">Material</span><input type="search" name="material" value="${e(q.material ?? '')}" maxlength="60" placeholder="e.g. 925 Sterling Silver"></label></fieldset>
    ${option('purity', 'Purity / plating', [['', 'All'], ['925', '925'], ['18K Plated', '18K plated'], ['22K Plated', '22K plated']], q)}
    ${option('colour', 'Metal colour', [['', 'All'], ['Gold', 'Gold'], ['Rose Gold', 'Rose gold'], ['Silver', 'Silver'], ['Oxidised', 'Oxidised'], ['Multi', 'Multi']], q)}
    ${option('occasion', 'Occasion', [['', 'All'], ['Daily Wear', 'Daily wear'], ['Festive', 'Festive'], ['Bridal', 'Bridal'], ['Party', 'Party'], ['Office', 'Office'], ['Gifting', 'Gifting']], q)}
    <label class="f-check"><input type="checkbox" name="in_stock" value="1" ${q.in_stock === '1' ? 'checked' : ''}><span>In stock only</span></label>
    <div class="f-actions"><a class="btn btn-ghost" href="${e(st.basePath)}${q.q ? `?q=${encodeURIComponent(q.q)}` : ''}">Clear</a><button class="btn" type="submit">Show results</button></div>
  </form>`;
}
