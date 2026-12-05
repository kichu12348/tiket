export interface ShareTarget {
  id: "whatsapp" | "x" | "linkedin" | "email";
  label: string;
  href: string;
}

/** Plain share links. Nothing is sent to our servers. */
export function getShareTargets(title: string, url: string): ShareTarget[] {
  const text = encodeURIComponent(title);
  const link = encodeURIComponent(url);

  return [
    {
      id: "whatsapp",
      label: "WhatsApp",
      href: `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`,
    },
    {
      id: "x",
      label: "X",
      href: `https://twitter.com/intent/tweet?text=${text}&url=${link}`,
    },
    {
      id: "linkedin",
      label: "LinkedIn",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${link}`,
    },
    {
      id: "email",
      label: "Email",
      href: `mailto:?subject=${text}&body=${link}`,
    },
  ];
}
