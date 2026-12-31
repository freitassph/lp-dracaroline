export const campaigns: readonly Readonly<{code: string; id: string}>[];
export const codes: readonly string[];
export function googleCampaign(params: URLSearchParams): Readonly<{code: string; id: string}> | undefined;
