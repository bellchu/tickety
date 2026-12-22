const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs, loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");
const { emailText } = loadPureTs("email-text.ts");
const { EmailDraftField } = loadComponentTs("email/EmailDraftField.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
});

test("email limits count trimmed Unicode code points without changing the original input", () => {
  for (const [field, limit] of [["search", 120], ["subject", 200], ["body", 50000]]) {
    for (const unit of ["a", "𠮷", "😀", "e\u0301", "👩‍💻"]) {
      const sample = Array.from(unit.repeat(limit + 1));
      for (const length of [limit - 1, limit, limit + 1]) {
        const value = sample.slice(0, length).join("");
        const raw = `  ${value}  `;
        const result = emailText(field, raw);
        assert.equal(result.raw, raw);
        assert.equal(result.value, value);
        assert.equal(result.length, length);
        assert.equal(result.limit, limit);
        assert.equal(result.valid, length <= limit);
        assert.equal(Boolean(result.error), !result.valid);
      }
    }
  }
});

test("search can be cleared and a message can contain line breaks but neither permits NUL", () => {
  for (const field of ["search", "subject", "body"]) {
    assert.equal(emailText(field, "").valid, field === "search");
    assert.equal(emailText(field, "").error, "");
    assert.equal(emailText(field, "   ").valid, field === "search");
    assert.equal(Boolean(emailText(field, "   ").error), field !== "search");
    assert.equal(emailText(field, "a\0b").valid, false);
  }
  for (const character of ["\t", "\n", "\r", "\u001f", "\u007f"]) {
    assert.equal(emailText("subject", "a" + character + "b").valid, false);
    assert.equal(emailText("body", "a" + character + "b").valid, true);
  }
});

test("draft controls retain overlong pastes and clear accessible and native errors on correction", () => {
  for (const [field, label, tag, limit] of [["subject", "Subject", "input", 200], ["body", "Message", "textarea", 50000]]) {
    let message;
    const node = { setCustomValidity: value => { message = value; } };
    for (const length of [limit + 1, limit]) {
      const raw = "😀".repeat(length);
      const tree = EmailDraftField({ label, text: emailText(field, raw) });
      const { props } = descendants(tree, tag)[0];
      assert.equal(props.value, raw);
      assert.equal(props.maxLength, undefined);
      assert.equal(props.required, true);
      assert.equal(descendants(tree, "label")[0].props.htmlFor, props.id);
      const error = descendants(tree, "p")[0].props;
      assert.equal(error.role, "status");
      const counter = descendants(tree, "span")[0].props;
      assert.equal(props["aria-describedby"], `${error.id} ${counter.id}`);
      assert.equal(counter.children[0], length.toLocaleString("en-US"));
      props.ref(node);
      assert.equal(message, error.children);
      assert.equal(Boolean(message), length > limit);
      assert.equal(Boolean(props["aria-invalid"]), length > limit);
    }
  }
});
