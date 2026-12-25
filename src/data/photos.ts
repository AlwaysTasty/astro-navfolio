import type { ImageMetadata } from 'astro';
import placeholder from '../assets/profile-photo.webp';
import { card } from './card';

type Images = Record<string, { default: ImageMetadata }>;

// Drop headshot.jpg, .png or .webp into src/assets/ and it is used on the homepage and the card.
const [headshot] = Object.values(
  import.meta.glob<{ default: ImageMetadata }>('../assets/headshot.{jpg,jpeg,png,webp}', {
    eager: true,
  }),
);
export const portrait = {
  src: headshot?.default ?? placeholder,
  alt: headshot ? `Portrait of ${card.fullName}` : '',
};

const slots: Images = import.meta.glob('../assets/projects/*/*.{jpg,jpeg,png,webp}', {
  eager: true,
});

/** The picture for a slot: src/assets/projects/<page>/<name>.jpg (or .png, .webp). */
export const findPhoto = (page: string, name: string) =>
  Object.entries(slots).find(
    ([path]) => path.replace(/\.\w+$/, '') === `../assets/projects/${page}/${name}`,
  )?.[1].default;
