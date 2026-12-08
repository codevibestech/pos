import { AsyncError, PartyOutstandingView } from "@pos/ui";
import { InventoryReportPending } from "@pos/ui/inventory";
import { Link, useLocation } from "react-router-dom";
import { DesktopLowStock } from "../ParityPages";
import { PARTIES_PATH } from "../../config";

export default function PartyReport() {
  const location = useLocation();
  const report = new URLSearchParams(location.search).get("report_type");
  if (report === "party wise outstanding") return <PartyOutstandingView backTo={PARTIES_PATH} />;
  if (report === "low stock summary") return <DesktopLowStock />;
  if (
    ["rate list", "item sales summary", "imei/serial no report", "item batch report"].includes(
      report ?? "",
    )
  )
    return <InventoryReportPending backTo="/app/home/items" />;
  return (
    <AsyncError title="This report is still in development.">
      <Link to={PARTIES_PATH}>Back to Parties</Link>
    </AsyncError>
  );
}
