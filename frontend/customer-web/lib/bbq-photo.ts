export function bbqFallbackPhoto(name: string, categoryName?: string) {
  const text = (name + " " + (categoryName ?? "")).toLocaleLowerCase("vi");
  const photo = [
    [/sườn|ribs|heo/, "ribs"],
    [/hun khói|brisket/, "brisket"],
    [/bò|beef|steak/, "beef"],
    [/xúc xích|sausage/, "sausage"],
    [/pudding|tráng miệng/, "dessert"],
    [/trà|nước|đồ uống/, "tea"],
  ] as const;
  return `/images/bbq/${photo.find(([pattern]) => pattern.test(text))?.[1] ?? "bbq-feast"}.jpg`;
}
