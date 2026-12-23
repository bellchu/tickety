const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { emailText } = loadPureTs("email-text.ts");
const { RecipientControls } = loadComponentTs("email/RecipientControls.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": { Check: "check", Users: "agents", UserRound: "users" },
  "@/lib/utils": { cn: (...tokens) => tokens.join(" ") },
  "@/lib/email-recipients": loadPureTs("email-recipients.ts"),
  "@/components/ui/SearchField": { SearchField: "search" },
});

test("the checkmark and pressed state follow the chosen directory and explain switching", () => {
  for (const audience of ["agents", "users"]) {
    const changes = [];
    const controls = RecipientControls({ audience, search: emailText("search", ""), onAudience: next => changes.push(next) });
    const group = descendants(controls, "div").find(node => node.props.role === "group");
    const [hint] = descendants(controls, "p");
    assert.equal(group.props["aria-describedby"], hint.props.id);
    assert.match(hint.props.children.join(""), /50 recipients.*clears your selection/);
    const buttons = descendants(group, "button");
    assert.equal(buttons.length, 2);
    for (const [i, value] of ["agents", "users"].entries()) {
      const button = buttons[i];
      assert.equal(button.props.type, "button");
      assert.equal(button.props["aria-pressed"], value === audience);
      assert.equal(descendants(button, "check").length, Number(value === audience));
      button.props.onClick();
    }
    assert.deepEqual(changes, ["agents", "users"]);
  }
});

test("the labelled search preserves raw input, validation and retry focus for each audience", () => {
  for (const audience of ["agents", "users"]) {
    for (const length of [0, 1, 119, 120, 121]) {
      const raw = "  " + "𠮷".repeat(length) + " ";
      const search = emailText("search", raw);
      const changes = [];
      const inputRef = { current: null };
      const controls = RecipientControls({ audience, search, inputRef, onSearch: term => changes.push(term) });
      const field = descendants(controls, "search")[0].props;
      assert.equal(field.inputRef, inputRef);
      assert.equal(field.label, "Search " + audience);
      assert.equal(field.showLabel, true);
      assert.equal(field.clearLabel, "Clear recipient search");
      assert.equal(field.value, raw);
      assert.equal(field.error, search.error);
      field.onChange("");
      assert.deepEqual(changes, [""]);
    }
  }
});
