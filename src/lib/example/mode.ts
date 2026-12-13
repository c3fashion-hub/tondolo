// The example wedding anyone can look around without an email, at /w/example (served by
// src/app/example). Its screens use the example data; nothing on them is ever sent to the database.
export const EXAMPLE_ID = "example";
export const isExample = (weddingId: string | null | undefined) => weddingId === EXAMPLE_ID;
export const EXAMPLE_NOT_SAVED = "This is an example wedding, so changes aren't saved. Set up your own wedding to keep them.";
