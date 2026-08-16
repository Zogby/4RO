export function maintenancePathForCustomer(customerId: number) {
  return `/maintenance?customerId=${customerId}`;
}

export function customerIdFromSearch(search: string) {
  const candidate = new URLSearchParams(search).get("customerId");
  return candidate && /^\d+$/.test(candidate) ? candidate : "";
}

export function hasPreselectedMaintenanceCustomer(search: string) {
  return Boolean(customerIdFromSearch(search));
}
