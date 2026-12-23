import type { Metadata } from "next";
import VideoLibrary from "./video-library";

export const metadata: Metadata = {
  title: "Видеоҳо | MAHMADALI SECURITY ULTIMATE",
  description: "Видеоҳои нашршудаи MAHMADALI SECURITY ULTIMATE-ро тамошо кунед.",
};

export default function VideosPage() {
  return <VideoLibrary />;
}
