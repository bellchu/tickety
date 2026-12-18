const assert = require("node:assert/strict");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs } = require("./helpers/load-pure-ts");

class APIError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function loadCheck() {
  return loadComponentTs("settings/AtlassianConnectionTest.tsx", {
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@tanstack/react-query": { useMutation: (options) => options },
    "lucide-react": { Plug: () => null },
    "@/lib/api": {
      APIError,
      api: { testAtlassianConnection: (product, payload) => [product, JSON.parse(JSON.stringify(payload))] },
    },
    "@/components/ui": {
      Alert: ({ title, children }) => React.createElement("div", null, title, children),
      Button: ({ children, pending, pendingLabel, onClick }) => {
        if (!pending) onClick();
        return React.createElement("button", { disabled: pending }, pending ? pendingLabel : children);
      },
    },
  });
}

test("Atlassian tests send only the selected product fields and omit the stored mask", () => {
  const { useAtlassianTest } = loadCheck();
  const form = {
    JIRA_BASE_URL: "team.atlassian.net", JIRA_PROJECT_KEY: " IT ",
    JIRA_EMAIL: "jira@example.org", JIRA_API_TOKEN: "****",
    CONFLUENCE_BASE_URL: "other.atlassian.net", CONFLUENCE_SPACE_ID: "22",
    CONFLUENCE_EMAIL: "wiki@example.org", CONFLUENCE_API_TOKEN: "new-token",
    CUSTOM_API_KEY: "unrelated-secret",
  };
  const jira = useAtlassianTest("Jira", form);
  assert.equal(jira.retry, false);
  assert.deepEqual(jira.mutationFn(), ["jira", {
    site: "team.atlassian.net", target: "IT", email: "jira@example.org",
  }]);
  assert.deepEqual(useAtlassianTest("Confluence", form).mutationFn(), ["confluence", {
    site: "other.atlassian.net", target: "22", email: "wiki@example.org", token: "new-token",
  }]);
});

test("Both connection buttons expose pending, success and error feedback", () => {
  const { AtlassianConnectionTest } = loadCheck();
  for (const product of ["Jira", "Confluence"]) {
    let clicks = 0;
    const render = (state) => renderToStaticMarkup(React.createElement(AtlassianConnectionTest, {
      product, check: { mutate: () => clicks++, ...state },
    }));
    assert.match(render({}), /Test Connection/);
    assert.equal(clicks, 1);
    assert.match(render({ isPending: true }), /disabled="">Testing…/);
    assert.equal(clicks, 1);
    const target = product === "Jira" ? "IT" : "51";
    const success = render({ data: { target, site: "team.atlassian.net" } });
    assert.match(success, new RegExp(product + " connection verified"));
    assert.match(success, product === "Jira" ? /project IT/ : /space 51/);
    assert.match(render({ isError: true, error: new APIError("Check account permissions", 502) }), /Check account permissions/);
    assert.match(render({ isError: true, error: new APIError("Forbidden", 403) }), /administrator/);
  }
});
