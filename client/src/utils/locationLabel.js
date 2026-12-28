const LOCATION_SEPARATOR = " › ";

export function splitLocationLabel(label) {
  const segments = String(label ?? "").split(LOCATION_SEPARATOR);
  const title = segments.pop() ?? "";
  return {
    title,
    parentPath: segments.join(LOCATION_SEPARATOR),
  };
}
