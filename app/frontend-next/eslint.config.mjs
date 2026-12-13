import react from "@eslint-react/eslint-plugin";
import next from "@next/eslint-plugin-next";
import parser from "@typescript-eslint/parser";
import { defineConfig, globalIgnores } from "eslint/config";
import { importX } from "eslint-plugin-import-x";
import a11y from "eslint-plugin-jsx-a11y-x";
import reactHooks from "eslint-plugin-react-hooks";

export default defineConfig([
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    extends: [next.configs["core-web-vitals"], reactHooks.configs.flat.recommended],
    languageOptions: {
      parser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { react, "jsx-a11y": a11y, "import-x": importX },
    rules: {
      "import-x/no-anonymous-default-export": "error",
      "jsx-a11y/alt-text": ["error", { elements: ["img"], img: ["Image"] }],
      "jsx-a11y/aria-props": "error",
      "jsx-a11y/aria-proptypes": "error",
      "jsx-a11y/aria-unsupported-elements": "error",
      "jsx-a11y/role-has-required-aria-props": "error",
      "jsx-a11y/role-supports-aria-props": "error",
      "react-hooks/set-state-in-effect": "off",
      "react/no-missing-component-display-name": "error",
      "react/no-missing-key": "error",
      "react/no-duplicate-key": "error",
      "react/jsx-no-comment-textnodes": "error",
      "react/jsx-no-children-prop": "error",
      "react/dom-no-dangerously-set-innerhtml-with-children": "error",
      "react/no-direct-mutation-state": "error",
      "react/dom-no-find-dom-node": "error",
      "react/dom-no-render": "error",
      "react/dom-no-hydrate": "error",
      "react/dom-no-render-return-value": "error",
      "react/no-component-will-mount": "error",
      "react/no-component-will-receive-props": "error",
      "react/no-component-will-update": "error",
      "no-restricted-properties": [
        "error",
        { object: "React", property: "createClass" },
        { object: "React", property: "PropTypes" },
        { object: "ReactDOM", property: "unmountComponentAtNode", message: "Use root.unmount()." },
        { object: "ReactDOMServer", property: "renderToNodeStream" },
      ],
      "no-restricted-syntax": [
        "error",
        { selector: "JSXAttribute[name.name='ref'] > Literal", message: "Use a ref object or callback." },
        { selector: "CallExpression[callee.property.name='isMounted']", message: "Remove the legacy isMounted call." },
        { selector: "JSXText[raw=/['\"}>]/]", message: "Escape special characters in JSX text." },
        { selector: "MethodDefinition[key.name='render']:not(:has(ReturnStatement))", message: "Return the rendered element." },
      ],
    },
  },
]);
