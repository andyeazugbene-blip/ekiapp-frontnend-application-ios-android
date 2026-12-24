import React, { useState } from "react";
import { Image, ImageProps } from "react-native";
import { smallPhoto, type PhotoSize } from "../../utils/smallPhoto";

interface SmallImageProps extends Omit<ImageProps, "source"> {
  uri: string;
  /** "list" for rows and cards, "full" for a photo as wide as the screen. */
  size?: PhotoSize;
}

/** Downloads a small copy of a photo, or the original when the copy can't be loaded. */
export function SmallImage({ uri, size = "list", onError, ...rest }: SmallImageProps) {
  const small = smallPhoto(uri, size);
  const [failed, setFailed] = useState<string | null>(null);

  if (small && failed !== small.uri) {
    return <Image fadeDuration={120} {...rest} source={small} onError={() => setFailed(small.uri)} />;
  }
  return <Image fadeDuration={120} {...rest} source={{ uri, cache: "force-cache" }} onError={onError} />;
}
