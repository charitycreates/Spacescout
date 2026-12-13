/* SpaceScout demo data. Every listing is sample data for demonstration only. */
window.SS_CONFIG = {
  currency: "UGX",
  commissionPercent: 10,      // configurable by admin (stored in localStorage override)
  holdMinutes: 30,            // temporary hold for booking requests
  locations: ["Kololo", "Nakasero", "Bugolobi", "Ntinda", "Muyenga", "Naguru", "Bukoto", "Kisementi", "Industrial Area"]
};

window.SS_ICONS = { heart: "<svg class=\"ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" ><path d=\"M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z\"/></svg>", heartFill: "<svg class=\"ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" ><path d=\"M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z\" fill=\"currentColor\"/></svg>", star: "<svg class=\"ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" ><path d=\"M12 3l2.6 5.6 6.1.7-4.5 4.1 1.2 6-5.4-3.1-5.4 3.1 1.2-6-4.5-4.1 6.1-.7z\" fill=\"#D7A86E\" stroke=\"#D7A86E\"/></svg>", pin: "<svg class=\"ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z\"/><circle cx=\"12\" cy=\"10\" r=\"2.5\"/></svg>", check: "<svg class=\"ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M8 12.5l2.5 2.5L16 9.5\"/></svg>" };

window.SS_CATEGORIES = [
  { id: "meeting", name: "Meeting & Business", icon: "<svg class=\"ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3\" y=\"7\" width=\"18\" height=\"5\" rx=\"1\"/><path d=\"M7 12v7M17 12v7M5 4h14\"/></svg>", desc: "Meeting rooms, boardrooms, coworking and training rooms." },
  { id: "studio", name: "Creative Studios", icon: "<svg class=\"ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M4 8h3l2-2.5h6L17 8h3v11H4z\"/><circle cx=\"12\" cy=\"13\" r=\"3.5\"/></svg>", desc: "Photo, video, podcast and content studios." },
  { id: "event", name: "Events & Celebrations", icon: "<svg class=\"ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"4\" y=\"9\" width=\"16\" height=\"11\" rx=\"1\"/><path d=\"M3 9h18v3H3zM12 9v11\"/><path d=\"M12 9C10.5 6 7 6 7 7.8S10.5 9 12 9zM12 9c1.5-3 5-3 5-1.2S13.5 9 12 9z\"/></svg>", desc: "Birthday, wedding, garden and rooftop venues." },
  { id: "private", name: "Private & Lifestyle", icon: "<svg class=\"ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M7 3h10c0 4-2 7-5 7S7 7 7 3z\"/><path d=\"M12 10v9M8 21h8\"/></svg>", desc: "Private dining, lounges and gardens." },
  { id: "activity", name: "Activity & Experience", icon: "<svg class=\"ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12\"/></svg>", desc: "Sports, fitness, games and experience spaces." },
  { id: "learning", name: "Learning & Community", icon: "<svg class=\"ico\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M3 6c3-1.5 6-1.5 9 0v13c-3-1.5-6-1.5-9 0zM21 6c-3-1.5-6-1.5-9 0v13c3-1.5 6-1.5 9 0z\"/></svg>", desc: "Classrooms, seminar rooms and community halls." }
];

window.SS_AMENITIES = ["Wi-Fi", "Parking", "Projector", "Sound system", "Kitchen", "Air conditioning", "Generator backup", "Whiteboard", "Lighting kit", "Garden"];

window.SS_SPACES = [
  {
    id: "sp-1", name: "Kololo Boardroom", category: "meeting", location: "Kololo",
    capacity: 12, approval: "instant", verified: true, featured: true, addedAt: "2026-11-02",
    description: "A bright boardroom with a long table, screen and reliable Wi-Fi. Suited to client meetings and board sessions.",
    amenities: ["Wi-Fi", "Projector", "Air conditioning", "Whiteboard", "Parking"],
    pricing: { hourly: 80000, halfDay: 300000, fullDay: 520000 },
    images: ["#30213D", "#A78BCA"], rating: null, reviews: 0,
    rules: "No smoking. Clear the room at the end of the booking.",
    cancellation: "Free cancellation up to 48 hours before start. 50% refund within 48 hours."
  },
  {
    id: "sp-2", name: "Nakasero Photo & Video Studio", category: "studio", location: "Nakasero",
    capacity: 6, approval: "approval", verified: true, featured: true, addedAt: "2026-11-10",
    description: "Cyclorama backdrop, daylight-balanced lighting kit and a quiet changing room. Built for product and content shoots.",
    amenities: ["Lighting kit", "Sound system", "Air conditioning", "Wi-Fi", "Generator backup"],
    pricing: { hourly: 120000, halfDay: 450000, fullDay: 800000 },
    images: ["#A78BCA", "#30213D"], rating: null, reviews: 0,
    rules: "Owner staff must be present at check-in. Equipment is not to leave the studio.",
    cancellation: "Free cancellation up to 72 hours before start."
  },
  {
    id: "sp-3", name: "Bugolobi Garden Hall", category: "event", location: "Bugolobi",
    capacity: 120, approval: "approval", verified: true, featured: false, addedAt: "2026-10-28",
    description: "An open-air garden hall with a covered deck, string lights and a sound system. Good for birthdays and small weddings.",
    amenities: ["Garden", "Parking", "Sound system", "Kitchen", "Generator backup"],
    pricing: { hourly: 150000, halfDay: 600000, fullDay: 1100000 },
    images: ["#D7A86E", "#A78BCA"], rating: null, reviews: 0,
    rules: "Music must end by 10 pm. Decorations must be removed after the event.",
    cancellation: "Free cancellation up to 7 days before start."
  },
  {
    id: "sp-4", name: "Ntinda Training Room", category: "learning", location: "Ntinda",
    capacity: 30, approval: "instant", verified: false, featured: false, addedAt: "2026-12-01",
    description: "Classroom layout with individual desks, a projector and a whiteboard wall. Suited to workshops and training days.",
    amenities: ["Projector", "Whiteboard", "Wi-Fi", "Air conditioning"],
    pricing: { hourly: 60000, halfDay: 220000, fullDay: 380000 },
    images: ["#6B5E78", "#30213D"], rating: null, reviews: 0,
    rules: "Food is allowed in the lobby only.",
    cancellation: "Free cancellation up to 24 hours before start."
  },
  {
    id: "sp-5", name: "Muyenga Rooftop Lounge", category: "private", location: "Muyenga",
    capacity: 40, approval: "approval", verified: true, featured: true, addedAt: "2026-11-20",
    description: "A rooftop lounge with lake-view seating and a small bar area. Good for private dinners and celebrations.",
    amenities: ["Kitchen", "Sound system", "Parking", "Air conditioning"],
    pricing: { hourly: 100000, halfDay: 400000, fullDay: 700000 },
    images: ["#30213D", "#D7A86E"], rating: null, reviews: 0,
    rules: "Outside candles require approval. Closing time 11 pm.",
    cancellation: "Free cancellation up to 5 days before start."
  },
  {
    id: "sp-6", name: "Kisementi Podcast Studio", category: "studio", location: "Kisementi",
    capacity: 4, approval: "instant", verified: false, featured: false, addedAt: "2026-12-05",
    description: "Acoustically treated room with two mics, a mixing desk and a video camera for recording episodes.",
    amenities: ["Sound system", "Lighting kit", "Wi-Fi", "Air conditioning"],
    pricing: { hourly: 70000, halfDay: 250000, fullDay: 420000 },
    images: ["#A78BCA", "#6B5E78"], rating: null, reviews: 0,
    rules: "Bring your own storage for recordings.",
    cancellation: "Free cancellation up to 24 hours before start."
  }
];

window.SS_CATEGORY_IMAGE = function (colors, label) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 600'>
    <defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
      <stop offset='0' stop-color='${colors[0]}'/><stop offset='1' stop-color='${colors[1]}'/></linearGradient></defs>
    <rect width='800' height='600' fill='url(#g)'/>
    <text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-family='Manrope,Arial' font-size='44' font-weight='700' fill='white' opacity='.9'>${label}</text>
    <text x='50%' y='58%' dominant-baseline='middle' text-anchor='middle' font-family='Inter,Arial' font-size='20' fill='white' opacity='.7'>Demonstration image</text>
  </svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
};
