const paths = {
  flame: "M12 22c4 0 7-3 7-7 0-3-2-6-4-8 0 3-1 4-2 5 0-4-2-7-4-9 0 5-4 8-4 12 0 4 3 7 7 7Z",
  menu: "M3 3v5a3 3 0 0 0 6 0V3M6 3v18M19 21V3c-4 2-5 6-5 10h5",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  search: "m21 21-4-4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  bag: "M4 7h16l1 14H3L4 7Zm4 2V6a4 4 0 0 1 8 0v3",
  next: "m9 18 6-6-6-6",
  down: "m6 9 6 6 6-6",
  close: "m6 6 12 12M18 6 6 18",
  orders: "M6 4h12v17H6zM9 9h6m-6 4h6m-6 4h4",
  pin: "M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  chat: "M21 11a9 9 0 0 1-9 9H4l1-4a9 9 0 1 1 16-5Z",
  shield: "M12 22s8-4 8-12V5l-8-3-8 3v5c0 8 8 12 8 12Zm-3-10 2 2 4-4",
} satisfies Record<string, string>;

export function BbqIcon({ name, size = 18, fill = "none", strokeWidth = 2 }: { name: keyof typeof paths; size?: number; fill?: string; strokeWidth?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={fill}
    stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
