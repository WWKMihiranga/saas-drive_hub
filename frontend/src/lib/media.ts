/**
 * Unsplash photos (free Unsplash License, not Unsplash+), downloaded once and
 * served from /public/photos as WebP so they are cached for a year and work
 * offline. Every entry is credited on /credits.
 */
export interface Photo {
  /** Unsplash original (credited on /credits) */
  origin: string;
  alt: string;
  author: string;
  page: string;
  /** Background colour shown while loading / if the image is unavailable */
  tint: string;
}

/** Local optimised copies (WebP, 800 px + 480 px) with tiny blur placeholders. */
export const PHOTO_FILES: Record<string, { w: number; h: number; blur: string }> = {"whiteSedan": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRkwAAABXRUJQVlA4IEAAAADwAQCdASoQAAsAA4BaJYgCdAD0pnyVG0AA+6QXfFBGQx8OQGSTsY+6OPa4GUBg8iUMONpkB/NwEk18BWl6UAAA"},"testInstructor": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRnoAAABXRUJQVlA4IG4AAABQAgCdASoQAAsAA4BaJZwC7AYt9vyLjIW+6gAA/I/mqiXxs84HZfi3M0Wob7AQBl9d7MFQDHs5R4qth8H8hTlG0/56e8ECdBKxd+dCSrGsktoTq/4bp3ytKvX3oYNeK5pV1E3cG6049mSgxDAAAA=="},"driverToyota": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRmAAAABXRUJQVlA4IFQAAADwAQCdASoQAAsAA4BaJZwAApzvfY4cKUAA/uhb0I7xMcpvngcOSzlYdlcFtbjpUStcY+VfaJVdEbYFEggjvkF4chzUWXq5W8pstfVvyoMZZ/jXAAA="},"manDriving": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRmgAAABXRUJQVlA4IFwAAADwAQCdASoQAAsAA4BaJaQAAvZvRzPv9dgA/soPBCqUSpBnACY2OT3BN2Kp6A6PVMwwg3B0PnSlEnUM+eS3bYPR+85bx/MwRkN0uNQ4XL4IwVLzeRy9uozKKuroAA=="},"coupleInCar": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRmwAAABXRUJQVlA4IGAAAAAQAgCdASoQAAsAA4BaJQBOgMV9nAVFE0pgAPzl5A+DStXAvltprK1e8/fpHl83Rit3tHFMCOaO7zpXID9y0LJXysd7UIObgzk9c2CdI4WpUj8EOmsBCPdGws6xAzbbsAA="},"motorcycle": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRmIAAABXRUJQVlA4IFYAAAAQAgCdASoQAAsAA4BaJZQCw7EPSPLD0OwQAP7yE1BlpfqSnf15ZLmR7Ga2Gcg68vX5wrYyHma2xe7Lc8EUySOuXlH+mOmP29e+gflJGKYaaHdJhJHgAA=="},"tukLighthouse": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRmoAAABXRUJQVlA4IF4AAAAQAgCdASoQAAsAA4BaJYwCdAC27nf5UfMAAP5TzCBqx8kZFsGM2txk3f6juOTX7GSG6Jd6oru9pE4nmA0QmTXk/Qs7ENLf6WK5kwgrw9vXbrgyobCd7n1fP/vlEAAA"},"tukStreet": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRnwAAABXRUJQVlA4IHAAAABwAgCdASoQAAsAA4BaJYgCdAYub2uHZaWsgYjwAM4/zkLqzXFJWV+ME/AGfmlLdMkTVckbuxb5/oX5LcVZ59WtpuvAFR26Y3gzFzih2/tnXSXMy09fpccmSNplZXkV8pVDbXOS0tyWD5FCjIRGsAAA"},"bus": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRnIAAABXRUJQVlA4IGYAAAAwAgCdASoQAAsAA4BaJQBWAMXItjueL95sAAD+3fvAgeHtKvkl0PyKXYH6+NweU28u4zP1klcjipR+ekeu0xOg3vjNE9lZ39GNU/S+YF28jPJDQ6V3+HTgE/eP0MQt2J7O8a0VuAA="},"colombo": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRm4AAABXRUJQVlA4IGIAAADwAQCdASoQAAsAA4BaJZAC7ACi/owJhAAA/gt1ur49XFbcFejRT7XpkAXW0H9XbkuKfJbIWi+zwXiFDVu5tMRLb8f0wP8NB8fYXc/TsNa4iy2ylQrkoyIHzA6CpjXHcAAAAA=="},"carKey": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRnoAAABXRUJQVlA4IG4AAAAQAgCdASoQAAsAA4BaJYwC7ADwgV06OSugAMygfnbzQ+LKRKhCjer1DT0OdTT3vEvate/+WqqMfz6YdKhCxtdi1NMoz7Xyv+cglhy/nvJyn4w3sklV1nyo6qD3dfovflcDVMNOslJHWSnVyQAAAA=="},"cone": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRloAAABXRUJQVlA4IE4AAADwAQCdASoQAAsAA4BaJYwAAuirz664swAA4mLqy4VhOFkl5p8Kt7yHHGmFS3bfDZ9gAn8YKzLn5PL2QTBaIOkrIGFniRj15Cb89bD+AAA="},"mountainRoad": {"w": 800,"h": 533,"blur": "data:image/webp;base64,UklGRlAAAABXRUJQVlA4IEQAAADwAQCdASoQAAsAA4BaJZQCdAEPRGZt6AAA/lvxQ/NH8zGiGWKJO4Bs1KW9Qr/IvlpIMEd1hH+tckRZiUOsd2QFTAAAAA=="},"wheelHands": {"w": 800,"h": 1000,"blur": "data:image/webp;base64,UklGRo4AAABXRUJQVlA4IIIAAAAQBACdASoQABQAPu1iqU2ppaOiMAgBMB2JYwCw7Bws9n/pfw0FRIie/AD+ePcpeS3NPIPe/bBxHbr9jc9i1JpqpRNM8SGGbsIl4LDOHVLZBZ1w1/mbXVPhy7uyBkFVkRdeEza19eCtygOS8OiXvk9qFmhn9zBX2tdWgtLVTOpOYAAA"},"womanAtWheel": {"w": 800,"h": 1000,"blur": "data:image/webp;base64,UklGRpoAAABXRUJQVlA4II4AAAAQBACdASoQABQAPu1iqU2ppaOiMAgBMB2JYgAAXe8KtPvOgRfQiCTsAAD+6Ssw1mF/P8uURvobPTarLi0aPjlEuLm5zKcS8RS3LtyLYPiOZjHaXEpO8sV8IifY9j7Z4wsXbIC0WutCvngaAxwTKkqbd8K+xVKoSZndkysaWP1mFQO9+LYWqqyjlytcsAAA"}};

export const photoSrc = (key: string) => `/photos/${key}.webp`;

const u = (id: string) => `https://images.unsplash.com/${id}`;

export const PHOTOS = {
  wheelHands: {
    origin: u("photo-1524114051012-0a2aa8dae4e1"),
    alt: "Hands on a car steering wheel",
    author: "@ewitsoe",
    page: "https://unsplash.com/photos/NYFUVvKYAdI",
    tint: "#3a3f4f",
  },
  testInstructor: {
    origin: u("photo-1630406144797-821be1f35d75"),
    alt: "Driving test instructor with a clipboard beside a student",
    author: "@bastroloog",
    page: "https://unsplash.com/photos/tyhpK_QelPo",
    tint: "#6b7280",
  },
  womanAtWheel: {
    origin: u("photo-1578041262130-633307b3bfd6"),
    alt: "A learner sitting at the steering wheel",
    author: "@janbaborak",
    page: "https://unsplash.com/photos/4STq2B24S1k",
    tint: "#4b5563",
  },
  driverToyota: {
    origin: u("photo-1515086828834-023d61380316"),
    alt: "Person driving a car",
    author: "@jessicamaephotographyga",
    page: "https://unsplash.com/photos/sc7n5Xo-w1o",
    tint: "#52525b",
  },
  manDriving: {
    origin: u("photo-1516862523118-a3724eb136d7"),
    alt: "Man driving a car during the day",
    author: "@artmarkiv",
    page: "https://unsplash.com/photos/zAm1sdicGXc",
    tint: "#57534e",
  },
  coupleInCar: {
    origin: u("photo-1773063449875-332dff62b6e3"),
    alt: "Instructor and learner in a car during the day",
    author: "@holidayextras",
    page: "https://unsplash.com/photos/rfNyIluHPlo",
    tint: "#64748b",
  },
  whiteSedan: {
    origin: u("photo-1487537891204-8e3ba1a38082"),
    alt: "White sedan in a car park",
    author: "@gitfo",
    page: "https://unsplash.com/photos/DYOAKt8LGIk",
    tint: "#9ca3af",
  },
  motorcycle: {
    origin: u("photo-1773186704015-61ecf611a3cd"),
    alt: "Blue and black motorcycle parked outdoors",
    author: "@audhd_enjoyer",
    page: "https://unsplash.com/photos/pQ3oaH_EQhI",
    tint: "#1e3a5f",
  },
  tukLighthouse: {
    origin: u("photo-1704797390325-b057758d8c3d"),
    alt: "Three-wheeler parked in front of Galle lighthouse",
    author: "@mattdany",
    page: "https://unsplash.com/photos/FOYmbDX-sTs",
    tint: "#a16207",
  },
  tukStreet: {
    origin: u("photo-1776331714423-d1e00d511151"),
    alt: "Red three-wheeler on a sunny street",
    author: "@zoshuacolah",
    page: "https://unsplash.com/photos/o1cIbfI_7rc",
    tint: "#9f1239",
  },
  bus: {
    origin: u("photo-1743007783972-a492a79a2457"),
    alt: "Blue bus driving down a sunny street",
    author: "@zoshuacolah",
    page: "https://unsplash.com/photos/Df9yWaVA56c",
    tint: "#1e40af",
  },
  colombo: {
    origin: u("photo-1790473160902-f7625fa34d45"),
    alt: "Lotus Tower above a busy Colombo street with three-wheelers",
    author: "@thilinaalagiyawanna",
    page: "https://unsplash.com/photos/MZ7-KEF_3b0",
    tint: "#374151",
  },
  carKey: {
    origin: u("photo-1653565217811-85b41bcd1edb"),
    alt: "A hand holding a car key",
    author: "@ivankazlouskij",
    page: "https://unsplash.com/photos/RL5ThSy5LR0",
    tint: "#27272a",
  },
  cone: {
    origin: u("photo-1602562775100-bdff2108c7d6"),
    alt: "Orange and white traffic cone",
    author: "@eduschadesoares",
    page: "https://unsplash.com/photos/qxy9rs366GE",
    tint: "#c2410c",
  },
  mountainRoad: {
    origin: u("photo-1552055642-554ec085233a"),
    alt: "Aerial view of a winding mountain road",
    author: "@malcoo",
    page: "https://unsplash.com/photos/NmsAYdT-0hY",
    tint: "#365314",
  },
} satisfies Record<string, Photo>;

export type PhotoKey = keyof typeof PHOTOS;
