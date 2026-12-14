import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import {
  dashboardAction,
  loadDashboard,
} from "../services/qa/dashboard.server";
export { default } from "../components/qa-dashboard";
export const loader = ({ request }: LoaderFunctionArgs) =>
  loadDashboard(request);
export const action = ({ request }: ActionFunctionArgs) =>
  dashboardAction(request);
