import { useState } from "react";
import { fileUrl } from "../services/api";
import { ImageItem } from "../types";

interface Props {
  image: Pick<ImageItem, "url" | "thumb_url" | "filename">;
  className?: string;
  full?: boolean;
}

export default function ImageThumb({ image, className = "", full = false }: Props) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className={`relative overflow-hidden bg-slate-100 ${className}`}>
      {!loaded && <div className="absolute inset-0 skeleton" />}
      <img
        loading="lazy"
        src={fileUrl(full ? image.url : image.thumb_url)}
        alt={image.filename}
        className={`h-full w-full object-cover transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
        onLoad={() => setLoaded(true)}
      />
    </div>
  );
}
