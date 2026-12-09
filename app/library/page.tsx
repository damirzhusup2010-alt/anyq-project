import { redirect } from "next/navigation";

// Keep bookmarks from earlier versions useful after the catalogue was retired.
export default function FormerLibrary() {
  redirect("/studio");
}
