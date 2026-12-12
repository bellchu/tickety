const assert = require("node:assert/strict");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs } = require("./helpers/load-pure-ts");

const message = ({ title, children }) => React.createElement("div", {}, title, children);
const charts = loadComponentTs("reports/ReportCharts.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": require("lucide-react"),
  recharts: require("recharts"),
  "@/components/ui": { Alert: message, EmptyState: message, ErrorState: message, Skeleton: message },
});

function render(component, props) {
  return renderToStaticMarkup(React.createElement(component, { data: [], ...props }));
}

test("every report chart renders loading, empty, and error states", () => {
  for (const component of Object.values(charts)) {
    assert.match(render(component, { loading: true }), /Loading report/);
    assert.match(render(component, {}), /No data available/);
    assert.match(render(component, { error: true }), /Report unavailable/);
  }
});

test("report charts expose ranges, group limits, labels and sample sizes", () => {
  const volume = render(charts.VolumeChart, {
    data: [{ day: "Monday", count: 7 }, { day: "Tuesday", count: 2 }],
  });
  assert.match(volume, /ranges from 2 to 7 tickets/);
  const data = [{ name: "Ops & Support", value: 12, count: 4 }];
  const category = render(charts.CategoryChart, {
    data, response: { truncated: true, total_categories: 102 },
  });
  assert.match(category, /Showing 1 of 102 categories/);
  assert.match(category, /Ops &amp; Support/);
  const series = render(charts.CustomSeriesCard, { data, unit: "hours", style: "bar" });
  assert.match(series, /4 tickets/);
  assert.match(series, /Ops &amp; Support/);
});
