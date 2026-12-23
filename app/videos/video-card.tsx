export type PublishedVideo = {
  id: string;
  title: string;
  description: string;
  status: "published";
  video: { id: string; name: string; mimeType: string; size: number };
  thumbnail?: { id: string; name: string; mimeType: string; size: number };
  createdAt: string;
};

export default function VideoCard({ video }: { video: PublishedVideo }) {
  const { locale } = useLanguage();
  const dateLabel = formatDate(locale, video.createdAt);

  return (
    <article className="public-video-card">
      <video
        className="public-video-player"
        controls
        playsInline
        preload="none"
        poster={video.thumbnail ? `/api/videos/${video.id}/media/thumbnail` : undefined}
        aria-label={video.title}
      >
        <source src={`/api/videos/${video.id}/media/video`} type={video.video.mimeType} />
        {translate(locale, "Браузери шумо намоиши видеоро дастгирӣ намекунад.")}
      </video>
      <div className="public-video-copy">
        <h3>{video.title}</h3>
        <p>{video.description}</p>
        <time dateTime={video.createdAt}>{dateLabel}</time>
      </div>
    </article>
  );
}
import { formatDate, translate, useLanguage } from "../i18n";
