const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const dependencies = {
  "react/jsx-runtime": require("react/jsx-runtime"),
  react: { useId: () => "status", useRef: current => ({ current }) },
  "@/components/ui": { Alert: "alert", Button: "button" },
};

test("retrying recent tickets focuses the filter before refreshing without changing scope", () => {
  const { TimeReportFilter } = loadComponentTs("time/TimeReportFilter.tsx", {
    ...dependencies, "@/lib/time-entry": loadPureTs("time-entry.ts"),
  });
  for (const value of ["", "older"]) {
    const events = [];
    const selectRef = { current: { focus: () => events.push("focus") } };
    const filter = TimeReportFilter({
      selectRef, tickets: [], value, failed: true,
      onChange: id => events.push(id), onRetry: () => events.push("retry"),
    });
    const select = descendants(filter, "select")[0].props;
    assert.equal(select.ref, selectRef);
    descendants(filter, "alert")[0].props.action.props.onClick();
    assert.deepEqual(events, ["focus", "retry"]);
  }
});

test("retrying a dialog lookup restores its search field without clearing or editing the query", () => {
  const { TicketSearchField } = loadComponentTs("ticket/TicketSearchField.tsx", {
    ...dependencies, "@/components/ui/SearchField": { SearchField: "search" },
  });
  for (const value of ["", "T-1", "𠮷".repeat(200)]) {
    for (const failed of [false, true]) {
      const events = [];
      const field = TicketSearchField({
        value, failed, onChange: term => events.push(term), onRetry: () => events.push("retry"),
      });
      const search = descendants(field, "search")[0].props;
      assert.equal(search.value, value);
      const alerts = descendants(field, "alert");
      assert.equal(alerts.length, Number(failed));
      if (!failed) continue;
      search.inputRef.current = { focus: () => events.push("focus") };
      alerts[0].props.action.props.onClick();
      assert.deepEqual(events, ["focus", "retry"]);
    }
  }
});
