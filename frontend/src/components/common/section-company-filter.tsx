import { useOutletContext } from "react-router-dom";
import { CompanyFilter } from "./company-filter";

/** El módulo decide la ubicación; el layout conserva el control de permisos. */
export function SectionCompanyFilter() {
  const context = useOutletContext<{ canFilterCompany: boolean } | null>();
  return context?.canFilterCompany ? <CompanyFilter/> : null;
}
