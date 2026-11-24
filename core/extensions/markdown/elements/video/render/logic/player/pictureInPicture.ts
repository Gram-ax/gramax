export const isInPictureInPicture = (video: HTMLVideoElement) => document.pictureInPictureElement === video;

export const exitPictureInPicture = () => void document.exitPictureInPicture().catch(() => undefined);
