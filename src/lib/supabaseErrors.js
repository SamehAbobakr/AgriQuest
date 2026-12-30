// True when a Supabase RPC/table error means the related migration has not been applied yet.
export function isMissingFunctionError(message) {
  return /could not find the function|does not exist|schema cache/i.test(message || '');
}
