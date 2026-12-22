const assert = require("node:assert/strict");
const test = require("node:test");
const { clsx } = require("clsx");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { Alert } = loadComponentTs("ui/Feedback.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": require("lucide-react"),
  "@/lib/utils": { cn: clsx },
  "./Button": {},
});

test("alert titles preserve the body’s full contrast and announcement priority", () => {
  for (const variant of ["info", "success", "warning", "danger"]) {
    for (const title of [undefined, "Status"]) {
      const alert = Alert({ variant, title, children: "Details" });
      assert.equal(alert.props.role, variant === "danger" ? "alert" : "status");
      const body = descendants(alert, "div").find(node => node.props.children === "Details");
      assert.doesNotMatch(body.props.className, /opacity-/);
      assert.equal(body.props.className.includes("mt-0.5"), Boolean(title));
    }
  }
});
