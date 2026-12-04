import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, useLoaderData, useRouteError } from "react-router";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import AgentQA, { action as compareAction } from "../app.agent-qa";
import { loadDashboard } from "../../services/qa/dashboard.server";

import { login } from "../../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";

import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop") || request.headers.has("authorization")) {
    const dashboard = await loadDashboard(request);
    return {
      ...dashboard,
      showForm: false as const,
      apiKey: process.env.SHOPIFY_API_KEY || "",
    };
  }

  return { showForm: Boolean(login), apiKey: "" };
};

export default function App() {
  const { showForm, apiKey } = useLoaderData<typeof loader>();

  if (!showForm) {
    return (
      <AppProvider apiKey={apiKey}>
        <AgentQA />
      </AppProvider>
    );
  }

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>AgentProof</h1>
        <p className={styles.text}>
          Connect a development store to compare buyer answers with its
          settings.
        </p>
        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" />
              <span>e.g: my-shop-domain.myshopify.com</span>
            </label>
            <button className={styles.button} type="submit">
              Log in
            </button>
          </Form>
        )}
      </div>
    </div>
  );
}

// The launch URL is also an authenticated entry, without an iframe redirect.
export const action = (args: ActionFunctionArgs) => compareAction(args);
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}
export const headers: HeadersFunction = (args) => boundary.headers(args);
