/** Editable cabin-detail defaults (ratings, rules, standouts, amenities, photo layout refs). */
import type { CabinAmenityGroup } from './cabin-detail-types';

export interface CabinSleepingDefault {
  readonly name: string;
  readonly beds: string;
  readonly photoKey: string | null;
}

export interface CabinDetailDefaults {
  readonly routeSlug: string;
  readonly name: string;
  readonly airbnbRating: number;
  readonly airbnbRatingLabel: string;
  readonly airbnbReviewCount: number;
  readonly guestFavorite: boolean;
  readonly bedrooms: number;
  readonly beds: number;
  readonly baths: number;
  readonly privateEntrance: boolean;
  readonly squareFeet: number | null;
  readonly acreage: number;
  readonly quietHours: string | null;
  readonly petFeeUsd: number;
  readonly standout: readonly string[];
  readonly featuredFill: readonly string[];
  readonly sleeping: readonly CabinSleepingDefault[];
  readonly amenityGroups: readonly CabinAmenityGroup[];
}

export interface CabinPhotoLayout {
  readonly heroKey: string;
  readonly mosaicKeys: readonly string[];
  readonly carouselKeys: readonly string[];
  readonly tour: Readonly<Record<string, readonly string[]>>;
  readonly allPhotoKeys: readonly string[];
}

/** Shared house-rule bullets (pets section stays in the template). */
export const CABIN_HOUSE_RULES = [
  'Up to 4 overnight guests.',
  'Children welcome.',
  'No parties or events.',
  'No commercial photography.',
  'Smoking prohibited; a $300 cleaning fee may apply.',
] as const;

export const CABIN_DETAIL_DEFAULTS: Record<string, CabinDetailDefaults> = {
  "black-gum-getaway-cozy-forest-a-frame-near-bentonville": {
    "routeSlug": "black-gum-getaway-cozy-forest-a-frame-near-bentonville",
    "name": "Black Gum Getaway",
    "airbnbRating": 4.99,
    "airbnbRatingLabel": "4.99",
    "airbnbReviewCount": 83,
    "guestFavorite": true,
    "bedrooms": 2,
    "beds": 3,
    "baths": 1,
    "privateEntrance": false,
    "squareFeet": null,
    "acreage": 70,
    "quietHours": "11:00 PM–7:00 AM",
    "petFeeUsd": 50,
    "standout": [
      "Pool table",
      "Indoor fireplace",
      "Fire pit"
    ],
    "featuredFill": [
      "Wifi",
      "Kitchen",
      "Air conditioning",
      "Free parking on premises",
      "Self check-in",
      "Keypad",
      "BBQ grill",
      "Board games"
    ],
    "sleeping": [
      {
        "name": "Bedroom 1",
        "beds": "1 queen bed",
        "photoKey": "black-gum-getaway/11-bedroom-1-queen-7032a069a5"
      },
      {
        "name": "Bedroom 2",
        "beds": "2 single beds",
        "photoKey": "shared/bedroom-2-twin-beds-88f9fc9c2c"
      }
    ],
    "amenityGroups": [
      {
        "title": "Bathroom",
        "items": [
          "Hair dryer",
          "Body soap",
          "Hot water"
        ]
      },
      {
        "title": "Bedroom and laundry",
        "items": [
          "Bed linens",
          "Extra pillows and blankets",
          "Room-darkening shades",
          "Clothing storage"
        ]
      },
      {
        "title": "Entertainment",
        "items": [
          "TV",
          "Pool table"
        ]
      },
      {
        "title": "Family",
        "items": [
          "Crib",
          "Board games"
        ]
      },
      {
        "title": "Heating and cooling",
        "items": [
          "Air conditioning",
          "Indoor fireplace: electric",
          "Heating"
        ]
      },
      {
        "title": "Home safety",
        "items": [
          "Exterior security cameras on property",
          "Smoke alarm"
        ]
      },
      {
        "title": "Internet and office",
        "items": [
          "Wifi",
          "Dedicated workspace"
        ]
      },
      {
        "title": "Kitchen and dining",
        "items": [
          "Kitchen",
          "Refrigerator",
          "Microwave",
          "Cooking basics",
          "Dishes and silverware",
          "Freezer",
          "Oven",
          "Coffee maker: Keurig coffee machine",
          "Wine glasses",
          "Toaster",
          "Baking sheet",
          "Barbecue utensils",
          "Coffee"
        ]
      },
      {
        "title": "Outdoor",
        "items": [
          "Fire pit",
          "Outdoor dining area",
          "BBQ grill"
        ]
      },
      {
        "title": "Parking and facilities",
        "items": [
          "Free parking on premises"
        ]
      },
      {
        "title": "Services",
        "items": [
          "Pets allowed",
          "Self check-in",
          "Keypad"
        ]
      }
    ]
  },
  "black-walnut-bungalow-cozy-forest-a-frame-near-bentonville": {
    "routeSlug": "black-walnut-bungalow-cozy-forest-a-frame-near-bentonville",
    "name": "Black Walnut Bungalow",
    "airbnbRating": 4.99,
    "airbnbRatingLabel": "4.99",
    "airbnbReviewCount": 92,
    "guestFavorite": true,
    "bedrooms": 2,
    "beds": 2,
    "baths": 1,
    "privateEntrance": false,
    "squareFeet": null,
    "acreage": 70,
    "quietHours": "10:00 PM–8:00 AM",
    "petFeeUsd": 50,
    "standout": [
      "Pool table",
      "Dedicated workspace"
    ],
    "featuredFill": [
      "Wifi",
      "Kitchen",
      "Air conditioning",
      "Free parking on premises",
      "Self check-in",
      "Keypad",
      "BBQ grill",
      "Board games"
    ],
    "sleeping": [
      {
        "name": "Bedroom 1",
        "beds": "1 queen bed",
        "photoKey": "black-walnut-bungalow/10-loft-bedroom-view-d8c377a79a"
      },
      {
        "name": "Bedroom 2",
        "beds": "1 queen bed",
        "photoKey": "shared/loft-bedroom-windows-e6cdb815cf"
      }
    ],
    "amenityGroups": [
      {
        "title": "Bathroom",
        "items": [
          "Hair dryer",
          "Hot water"
        ]
      },
      {
        "title": "Bedroom and laundry",
        "items": [
          "Bed linens",
          "Extra pillows and blankets",
          "Room-darkening shades",
          "Clothing storage"
        ]
      },
      {
        "title": "Entertainment",
        "items": [
          "TV",
          "Pool table",
          "Books and reading material"
        ]
      },
      {
        "title": "Family",
        "items": [
          "Crib",
          "Board games"
        ]
      },
      {
        "title": "Heating and cooling",
        "items": [
          "Air conditioning",
          "Heating"
        ]
      },
      {
        "title": "Home safety",
        "items": [
          "Exterior security cameras on property",
          "Smoke alarm"
        ]
      },
      {
        "title": "Internet and office",
        "items": [
          "Wifi",
          "Dedicated workspace"
        ]
      },
      {
        "title": "Kitchen and dining",
        "items": [
          "Kitchen",
          "Refrigerator",
          "Cooking basics"
        ]
      },
      {
        "title": "Outdoor",
        "items": [
          "Shared BBQ grill: gas"
        ]
      },
      {
        "title": "Parking and facilities",
        "items": [
          "Free parking on premises"
        ]
      },
      {
        "title": "Services",
        "items": [
          "Pets allowed",
          "Self check-in",
          "Keypad"
        ]
      }
    ]
  },
  "dogwood-den--cozy-forest-a-frame-near-bentonville": {
    "routeSlug": "dogwood-den--cozy-forest-a-frame-near-bentonville",
    "name": "Dogwood Den",
    "airbnbRating": 4.97,
    "airbnbRatingLabel": "4.97",
    "airbnbReviewCount": 60,
    "guestFavorite": true,
    "bedrooms": 2,
    "beds": 3,
    "baths": 1,
    "privateEntrance": false,
    "squareFeet": null,
    "acreage": 70,
    "quietHours": "11:00 PM–7:00 AM",
    "petFeeUsd": 50,
    "standout": [
      "Indoor fireplace",
      "Dedicated workspace"
    ],
    "featuredFill": [
      "Wifi",
      "Kitchen",
      "Air conditioning",
      "Free parking on premises",
      "Self check-in",
      "Keypad",
      "BBQ grill",
      "Board games"
    ],
    "sleeping": [
      {
        "name": "Bedroom 1",
        "beds": "2 single beds",
        "photoKey": "shared/bedroom-2-twin-beds-88f9fc9c2c"
      },
      {
        "name": "Bedroom 2",
        "beds": "1 queen bed",
        "photoKey": "shared/bedroom-queen-220128294d"
      },
      {
        "name": "Living room",
        "beds": "1 couch",
        "photoKey": null
      }
    ],
    "amenityGroups": [
      {
        "title": "Bathroom",
        "items": [
          "Hair dryer",
          "Shampoo",
          "Conditioner",
          "Hot water"
        ]
      },
      {
        "title": "Bedroom and laundry",
        "items": [
          "Bed linens",
          "Extra pillows and blankets",
          "Room-darkening shades",
          "Clothing storage"
        ]
      },
      {
        "title": "Entertainment",
        "items": [
          "TV"
        ]
      },
      {
        "title": "Family",
        "items": [
          "Crib"
        ]
      },
      {
        "title": "Heating and cooling",
        "items": [
          "Air conditioning",
          "Indoor fireplace",
          "Heating"
        ]
      },
      {
        "title": "Home safety",
        "items": [
          "Exterior security cameras on property",
          "Smoke alarm",
          "Carbon monoxide alarm"
        ]
      },
      {
        "title": "Internet and office",
        "items": [
          "Wifi",
          "Dedicated workspace"
        ]
      },
      {
        "title": "Kitchen and dining",
        "items": [
          "Kitchen",
          "Refrigerator",
          "Cooking basics",
          "Coffee maker: Keurig coffee machine"
        ]
      },
      {
        "title": "Outdoor",
        "items": [
          "Shared BBQ grill: gas"
        ]
      },
      {
        "title": "Parking and facilities",
        "items": [
          "Free parking on premises"
        ]
      },
      {
        "title": "Services",
        "items": [
          "Pets allowed",
          "Self check-in",
          "Keypad"
        ]
      }
    ]
  },
  "post-oak-perch-cozy-forest-a-frame-near-bentonville": {
    "routeSlug": "post-oak-perch-cozy-forest-a-frame-near-bentonville",
    "name": "Post Oak Perch",
    "airbnbRating": 4.99,
    "airbnbRatingLabel": "4.99",
    "airbnbReviewCount": 69,
    "guestFavorite": true,
    "bedrooms": 2,
    "beds": 2,
    "baths": 1,
    "privateEntrance": false,
    "squareFeet": 700,
    "acreage": 70,
    "quietHours": "10:00 PM–7:00 AM",
    "petFeeUsd": 50,
    "standout": [
      "Indoor fireplace",
      "Patio or balcony"
    ],
    "featuredFill": [
      "Wifi",
      "Kitchen",
      "Air conditioning",
      "Free parking on premises",
      "Self check-in",
      "Keypad",
      "BBQ grill",
      "Board games"
    ],
    "sleeping": [
      {
        "name": "Bedroom 1",
        "beds": "1 queen bed",
        "photoKey": "shared/bedroom-queen-f02cadbc0a"
      },
      {
        "name": "Bedroom 2",
        "beds": "1 queen bed",
        "photoKey": "shared/bedroom-queen-220128294d"
      }
    ],
    "amenityGroups": [
      {
        "title": "Bathroom",
        "items": [
          "Hair dryer",
          "Shampoo",
          "Conditioner",
          "Hot water"
        ]
      },
      {
        "title": "Bedroom and laundry",
        "items": [
          "Bed linens",
          "Extra pillows and blankets",
          "Room-darkening shades",
          "Clothing storage"
        ]
      },
      {
        "title": "Entertainment",
        "items": [
          "TV"
        ]
      },
      {
        "title": "Family",
        "items": [
          "Crib"
        ]
      },
      {
        "title": "Heating and cooling",
        "items": [
          "Air conditioning",
          "Indoor fireplace",
          "Heating - split type ductless system"
        ]
      },
      {
        "title": "Home safety",
        "items": [
          "Exterior security cameras on property",
          "Smoke alarm",
          "Carbon monoxide alarm"
        ]
      },
      {
        "title": "Internet and office",
        "items": [
          "Wifi"
        ]
      },
      {
        "title": "Kitchen and dining",
        "items": [
          "Kitchen",
          "Refrigerator",
          "Microwave",
          "Cooking basics",
          "Dishes and silverware",
          "Freezer",
          "Coffee maker",
          "Wine glasses",
          "Toaster",
          "Rice maker",
          "Coffee"
        ]
      },
      {
        "title": "Outdoor",
        "items": [
          "Patio or balcony",
          "Shared BBQ grill: gas"
        ]
      },
      {
        "title": "Parking and facilities",
        "items": [
          "Free parking on premises"
        ]
      },
      {
        "title": "Services",
        "items": [
          "Pets allowed",
          "Self check-in",
          "Keypad"
        ]
      }
    ]
  },
  "running-spring-retreat-cozy-forest-a-frame-near-bentonville": {
    "routeSlug": "running-spring-retreat-cozy-forest-a-frame-near-bentonville",
    "name": "Running Spring Retreat",
    "airbnbRating": 5,
    "airbnbRatingLabel": "5.0",
    "airbnbReviewCount": 67,
    "guestFavorite": true,
    "bedrooms": 2,
    "beds": 2,
    "baths": 1,
    "privateEntrance": false,
    "squareFeet": null,
    "acreage": 70,
    "quietHours": "11:00 PM–7:00 AM",
    "petFeeUsd": 50,
    "standout": [
      "Indoor fireplace",
      "Dedicated workspace"
    ],
    "featuredFill": [
      "Wifi",
      "Kitchen",
      "Air conditioning",
      "Free parking on premises",
      "Self check-in",
      "Keypad",
      "BBQ grill",
      "Board games"
    ],
    "sleeping": [
      {
        "name": "Bedroom 1",
        "beds": "1 queen bed",
        "photoKey": "running-spring-retreat/08-loft-bedroom-windows-4fb375519f"
      },
      {
        "name": "Bedroom 2",
        "beds": "1 queen bed",
        "photoKey": "shared/loft-bedroom-windows-4b0ce3fb6c"
      }
    ],
    "amenityGroups": [
      {
        "title": "Bathroom",
        "items": [
          "Hair dryer",
          "Shampoo",
          "Conditioner",
          "Hot water"
        ]
      },
      {
        "title": "Bedroom and laundry",
        "items": [
          "Bed linens",
          "Extra pillows and blankets",
          "Room-darkening shades",
          "Clothing storage"
        ]
      },
      {
        "title": "Entertainment",
        "items": [
          "TV"
        ]
      },
      {
        "title": "Family",
        "items": [
          "Crib"
        ]
      },
      {
        "title": "Heating and cooling",
        "items": [
          "Air conditioning",
          "Indoor fireplace",
          "Heating"
        ]
      },
      {
        "title": "Home safety",
        "items": [
          "Exterior security cameras on property",
          "Smoke alarm",
          "Carbon monoxide alarm"
        ]
      },
      {
        "title": "Internet and office",
        "items": [
          "Wifi",
          "Dedicated workspace"
        ]
      },
      {
        "title": "Kitchen and dining",
        "items": [
          "Kitchen",
          "Refrigerator",
          "Cooking basics",
          "Coffee maker: Keurig coffee machine"
        ]
      },
      {
        "title": "Outdoor",
        "items": [
          "Shared BBQ grill: gas"
        ]
      },
      {
        "title": "Parking and facilities",
        "items": [
          "Free parking on premises"
        ]
      },
      {
        "title": "Services",
        "items": [
          "Pets allowed",
          "Self check-in",
          "Keypad"
        ]
      }
    ]
  },
  "white-oak-haven-cozy-forest-a-frame-near-bentonville": {
    "routeSlug": "white-oak-haven-cozy-forest-a-frame-near-bentonville",
    "name": "White Oak Haven",
    "airbnbRating": 5,
    "airbnbRatingLabel": "5.0",
    "airbnbReviewCount": 55,
    "guestFavorite": true,
    "bedrooms": 2,
    "beds": 3,
    "baths": 1,
    "privateEntrance": true,
    "squareFeet": null,
    "acreage": 70,
    "quietHours": "11:00 PM–7:00 AM",
    "petFeeUsd": 50,
    "standout": [
      "Lake access",
      "Private entrance",
      "Indoor fireplace"
    ],
    "featuredFill": [
      "Wifi",
      "Kitchen",
      "Air conditioning",
      "Free parking on premises",
      "Self check-in",
      "Keypad",
      "BBQ grill",
      "Board games"
    ],
    "sleeping": [
      {
        "name": "Bedroom 1",
        "beds": "1 queen bed",
        "photoKey": "white-oak-haven/04-bedroom-loft-queen-d196892ee6"
      },
      {
        "name": "Bedroom 2",
        "beds": "2 single beds",
        "photoKey": "white-oak-haven/09-bedroom-2-twin-beds-ae3d9af1d4"
      }
    ],
    "amenityGroups": [
      {
        "title": "Bathroom",
        "items": [
          "Hair dryer",
          "Cleaning products",
          "Shampoo",
          "Conditioner",
          "Body soap",
          "Hot water",
          "Shower gel"
        ]
      },
      {
        "title": "Bedroom and laundry",
        "items": [
          "Bed linens",
          "Extra pillows and blankets",
          "Room-darkening shades",
          "Clothing storage"
        ]
      },
      {
        "title": "Entertainment",
        "items": [
          "TV"
        ]
      },
      {
        "title": "Family",
        "items": [
          "Crib",
          "Pack ’n play/Travel crib"
        ]
      },
      {
        "title": "Heating and cooling",
        "items": [
          "Air conditioning",
          "Indoor fireplace: electric",
          "Ceiling fan",
          "Heating"
        ]
      },
      {
        "title": "Home safety",
        "items": [
          "Exterior security cameras on property",
          "Smoke alarm"
        ]
      },
      {
        "title": "Internet and office",
        "items": [
          "Wifi",
          "Dedicated workspace"
        ]
      },
      {
        "title": "Kitchen and dining",
        "items": [
          "Kitchen",
          "Refrigerator",
          "Microwave",
          "Cooking basics",
          "Dishes and silverware",
          "Freezer",
          "Hot Plate electric stove",
          "Air Fry Combi Cooker single oven",
          "Coffee maker: Keurig coffee machine",
          "Wine glasses",
          "Toaster",
          "Barbecue utensils",
          "Dining table",
          "Coffee"
        ]
      },
      {
        "title": "Location features",
        "items": [
          "Lake access",
          "Private entrance"
        ]
      },
      {
        "title": "Outdoor",
        "items": [
          "Private patio or balcony",
          "Fire pit",
          "Outdoor furniture",
          "Outdoor dining area",
          "Shared BBQ grill: gas"
        ]
      },
      {
        "title": "Parking and facilities",
        "items": [
          "Free parking on premises"
        ]
      },
      {
        "title": "Services",
        "items": [
          "Pets allowed",
          "Long term stays allowed",
          "Self check-in",
          "Keypad"
        ]
      }
    ]
  }
};

export const CABIN_PHOTO_LAYOUT: Record<string, CabinPhotoLayout> = {
  "black-gum-getaway-cozy-forest-a-frame-near-bentonville": {
    "heroKey": "black-gum-getaway/08-living-room-0f602a01b2",
    "mosaicKeys": [
      "black-gum-getaway/08-living-room-0f602a01b2",
      "black-gum-getaway/02-living-room-aframe-windows-e6210f1eff",
      "black-gum-getaway/07-kitchen-a4d4061a64",
      "black-gum-getaway/11-bedroom-1-queen-7032a069a5",
      "black-gum-getaway/10-kitchen-living-b55652aad3"
    ],
    "carouselKeys": [
      "black-gum-getaway/08-living-room-0f602a01b2",
      "black-gum-getaway/07-kitchen-a4d4061a64",
      "black-gum-getaway/11-bedroom-1-queen-7032a069a5",
      "shared/exterior-snow-590b3220d4",
      "black-gum-getaway/02-living-room-aframe-windows-e6210f1eff",
      "black-gum-getaway/03-meadow-forest-view-1cd39ccde0",
      "shared/covered-deck-a763b4ec2a",
      "shared/property-entrance-cd23dd0b3b",
      "shared/living-dining-27d8f64168",
      "black-gum-getaway/09-dining-area-8d9b01449e",
      "black-gum-getaway/10-kitchen-living-b55652aad3",
      "shared/loft-bedroom-windows-4b0ce3fb6c",
      "shared/living-room-33eb805642",
      "shared/bedroom-single-bed-3d5d550361",
      "black-gum-getaway/15-fire-pit-creek-fe89ad5a73",
      "shared/bedroom-2-twin-beds-88f9fc9c2c",
      "black-gum-getaway/17-exterior-cabins-92674ece8b",
      "black-gum-getaway/18-bathroom-7c72951866",
      "shared/exterior-snow-c8b44b2377",
      "shared/exterior-snow-62d359e02b",
      "black-gum-getaway/21-deck-table-setting-d8db2dbdba",
      "shared/creek-waterfall-51a1a70bd8",
      "shared/shared-bbq-3eddee04ba",
      "shared/hot-plate-cooktop-930424909e",
      "shared/shared-picnic-area-19118ec192",
      "shared/shared-picnic-area-guests-c7999e4ecc",
      "shared/fire-pit-area-48a28f1ed7",
      "black-gum-getaway/28-kitchen-shelves-fb3aaa81ab",
      "black-gum-getaway/29-coffee-station-372b7d59ae",
      "shared/combi-cooker-5c54fa6b72",
      "black-gum-getaway/31-exterior-fall-02b22f05d8"
    ],
    "tour": {
      "Living Room": [
        "black-gum-getaway/02-living-room-aframe-windows-e6210f1eff",
        "shared/living-dining-27d8f64168",
        "black-gum-getaway/08-living-room-0f602a01b2",
        "shared/living-room-33eb805642"
      ],
      "Bedrooms": [
        "black-gum-getaway/11-bedroom-1-queen-7032a069a5",
        "shared/loft-bedroom-windows-4b0ce3fb6c",
        "shared/bedroom-single-bed-3d5d550361",
        "shared/bedroom-2-twin-beds-88f9fc9c2c"
      ],
      "Kitchen & Dining": [
        "black-gum-getaway/07-kitchen-a4d4061a64",
        "black-gum-getaway/09-dining-area-8d9b01449e",
        "black-gum-getaway/10-kitchen-living-b55652aad3",
        "shared/hot-plate-cooktop-930424909e",
        "black-gum-getaway/28-kitchen-shelves-fb3aaa81ab",
        "black-gum-getaway/29-coffee-station-372b7d59ae",
        "shared/combi-cooker-5c54fa6b72"
      ],
      "Bathroom": [
        "black-gum-getaway/18-bathroom-7c72951866"
      ],
      "Outdoor & Deck": [
        "shared/covered-deck-a763b4ec2a",
        "black-gum-getaway/21-deck-table-setting-d8db2dbdba"
      ],
      "Property Grounds": [
        "shared/exterior-snow-590b3220d4",
        "black-gum-getaway/03-meadow-forest-view-1cd39ccde0",
        "shared/property-entrance-cd23dd0b3b",
        "black-gum-getaway/15-fire-pit-creek-fe89ad5a73",
        "black-gum-getaway/17-exterior-cabins-92674ece8b",
        "shared/exterior-snow-c8b44b2377",
        "shared/exterior-snow-62d359e02b",
        "shared/creek-waterfall-51a1a70bd8",
        "shared/shared-bbq-3eddee04ba",
        "shared/shared-picnic-area-19118ec192",
        "shared/shared-picnic-area-guests-c7999e4ecc",
        "shared/fire-pit-area-48a28f1ed7",
        "black-gum-getaway/31-exterior-fall-02b22f05d8"
      ]
    },
    "allPhotoKeys": [
      "shared/exterior-snow-590b3220d4",
      "black-gum-getaway/02-living-room-aframe-windows-e6210f1eff",
      "black-gum-getaway/03-meadow-forest-view-1cd39ccde0",
      "shared/covered-deck-a763b4ec2a",
      "shared/property-entrance-cd23dd0b3b",
      "shared/living-dining-27d8f64168",
      "black-gum-getaway/07-kitchen-a4d4061a64",
      "black-gum-getaway/08-living-room-0f602a01b2",
      "black-gum-getaway/09-dining-area-8d9b01449e",
      "black-gum-getaway/10-kitchen-living-b55652aad3",
      "black-gum-getaway/11-bedroom-1-queen-7032a069a5",
      "shared/loft-bedroom-windows-4b0ce3fb6c",
      "shared/living-room-33eb805642",
      "shared/bedroom-single-bed-3d5d550361",
      "black-gum-getaway/15-fire-pit-creek-fe89ad5a73",
      "shared/bedroom-2-twin-beds-88f9fc9c2c",
      "black-gum-getaway/17-exterior-cabins-92674ece8b",
      "black-gum-getaway/18-bathroom-7c72951866",
      "shared/exterior-snow-c8b44b2377",
      "shared/exterior-snow-62d359e02b",
      "black-gum-getaway/21-deck-table-setting-d8db2dbdba",
      "shared/creek-waterfall-51a1a70bd8",
      "shared/shared-bbq-3eddee04ba",
      "shared/hot-plate-cooktop-930424909e",
      "shared/shared-picnic-area-19118ec192",
      "shared/shared-picnic-area-guests-c7999e4ecc",
      "shared/fire-pit-area-48a28f1ed7",
      "black-gum-getaway/28-kitchen-shelves-fb3aaa81ab",
      "black-gum-getaway/29-coffee-station-372b7d59ae",
      "shared/combi-cooker-5c54fa6b72",
      "black-gum-getaway/31-exterior-fall-02b22f05d8"
    ]
  },
  "black-walnut-bungalow-cozy-forest-a-frame-near-bentonville": {
    "heroKey": "black-walnut-bungalow/02-exterior-summer-bec08f8d4d",
    "mosaicKeys": [
      "black-walnut-bungalow/02-exterior-summer-bec08f8d4d",
      "black-walnut-bungalow/10-loft-bedroom-view-d8c377a79a",
      "black-walnut-bungalow/18-shared-game-room-books-games-b60ce90960",
      "shared/bedroom-queen-f02cadbc0a",
      "black-walnut-bungalow/12-covered-deck-c3b208513d"
    ],
    "carouselKeys": [
      "black-walnut-bungalow/02-exterior-summer-bec08f8d4d",
      "black-walnut-bungalow/18-shared-game-room-books-games-b60ce90960",
      "shared/bedroom-queen-f02cadbc0a",
      "shared/exterior-snow-62d359e02b",
      "shared/fall-colors-ce5e790027",
      "shared/property-entrance-cd23dd0b3b",
      "shared/living-dining-27d8f64168",
      "shared/living-room-33eb805642",
      "shared/loft-bedroom-windows-4b0ce3fb6c",
      "shared/bedroom-queen-220128294d",
      "black-walnut-bungalow/10-loft-bedroom-view-d8c377a79a",
      "shared/balcony-1ce1cb42fd",
      "black-walnut-bungalow/12-covered-deck-c3b208513d",
      "black-walnut-bungalow/13-bathroom-dd939c8e4a",
      "shared/exterior-snow-590b3220d4",
      "shared/exterior-cabins-eff4d01bbc",
      "shared/aerial-property-266dc30668",
      "shared/shared-game-room-pool-table-c4d2ca77fe",
      "shared/shared-fire-pit-bbq-5d60fcc248",
      "black-walnut-bungalow/20-fire-pit-creek-dca757bd0b",
      "shared/shared-picnic-area-e8040cc555",
      "shared/shared-bbq-3eddee04ba",
      "shared/shared-game-room-73a528be6b",
      "shared/shared-picnic-area-guests-c7999e4ecc",
      "shared/fire-pit-area-48a28f1ed7"
    ],
    "tour": {
      "Living Room": [
        "shared/living-dining-27d8f64168",
        "shared/living-room-33eb805642"
      ],
      "Bedrooms": [
        "shared/loft-bedroom-windows-4b0ce3fb6c",
        "shared/bedroom-queen-220128294d",
        "shared/bedroom-queen-f02cadbc0a",
        "black-walnut-bungalow/10-loft-bedroom-view-d8c377a79a"
      ],
      "Bathroom": [
        "black-walnut-bungalow/13-bathroom-dd939c8e4a"
      ],
      "Outdoor & Deck": [
        "shared/balcony-1ce1cb42fd",
        "black-walnut-bungalow/12-covered-deck-c3b208513d"
      ],
      "Property Grounds": [
        "shared/exterior-snow-62d359e02b",
        "black-walnut-bungalow/02-exterior-summer-bec08f8d4d",
        "shared/fall-colors-ce5e790027",
        "shared/property-entrance-cd23dd0b3b",
        "shared/exterior-snow-590b3220d4",
        "shared/exterior-cabins-eff4d01bbc",
        "shared/aerial-property-266dc30668",
        "shared/shared-game-room-pool-table-c4d2ca77fe",
        "black-walnut-bungalow/18-shared-game-room-books-games-b60ce90960",
        "shared/shared-fire-pit-bbq-5d60fcc248",
        "black-walnut-bungalow/20-fire-pit-creek-dca757bd0b",
        "shared/shared-picnic-area-e8040cc555",
        "shared/shared-bbq-3eddee04ba",
        "shared/shared-game-room-73a528be6b",
        "shared/shared-picnic-area-guests-c7999e4ecc",
        "shared/fire-pit-area-48a28f1ed7"
      ]
    },
    "allPhotoKeys": [
      "shared/exterior-snow-62d359e02b",
      "black-walnut-bungalow/02-exterior-summer-bec08f8d4d",
      "shared/fall-colors-ce5e790027",
      "shared/property-entrance-cd23dd0b3b",
      "shared/living-dining-27d8f64168",
      "shared/living-room-33eb805642",
      "shared/loft-bedroom-windows-4b0ce3fb6c",
      "shared/bedroom-queen-220128294d",
      "shared/bedroom-queen-f02cadbc0a",
      "black-walnut-bungalow/10-loft-bedroom-view-d8c377a79a",
      "shared/balcony-1ce1cb42fd",
      "black-walnut-bungalow/12-covered-deck-c3b208513d",
      "black-walnut-bungalow/13-bathroom-dd939c8e4a",
      "shared/exterior-snow-590b3220d4",
      "shared/exterior-cabins-eff4d01bbc",
      "shared/aerial-property-266dc30668",
      "shared/shared-game-room-pool-table-c4d2ca77fe",
      "black-walnut-bungalow/18-shared-game-room-books-games-b60ce90960",
      "shared/shared-fire-pit-bbq-5d60fcc248",
      "black-walnut-bungalow/20-fire-pit-creek-dca757bd0b",
      "shared/shared-picnic-area-e8040cc555",
      "shared/shared-bbq-3eddee04ba",
      "shared/shared-game-room-73a528be6b",
      "shared/shared-picnic-area-guests-c7999e4ecc",
      "shared/fire-pit-area-48a28f1ed7"
    ]
  },
  "dogwood-den--cozy-forest-a-frame-near-bentonville": {
    "heroKey": "dogwood-den/14-living-room-kitchen-abc0b8aaf1",
    "mosaicKeys": [
      "dogwood-den/14-living-room-kitchen-abc0b8aaf1",
      "dogwood-den/02-living-room-aframe-windows-afd33aa55d",
      "dogwood-den/17-living-room-spiral-stairs-a758fe22c0",
      "dogwood-den/20-workspace-desk-cfa2bd5495",
      "shared/bedroom-2-twin-beds-88f9fc9c2c"
    ],
    "carouselKeys": [
      "dogwood-den/14-living-room-kitchen-abc0b8aaf1",
      "dogwood-den/02-living-room-aframe-windows-afd33aa55d",
      "shared/bedroom-2-twin-beds-88f9fc9c2c",
      "shared/exterior-snow-c8b44b2377",
      "dogwood-den/03-living-room-de0448099c",
      "shared/bedroom-queen-220128294d",
      "shared/loft-bedroom-windows-e6cdb815cf",
      "shared/bedroom-single-bed-3d5d550361",
      "shared/covered-deck-a763b4ec2a",
      "shared/kitchen-dfb3044295",
      "shared/bathroom-e84640c1bc",
      "dogwood-den/11-meadow-forest-view-97f5280fd6",
      "shared/property-entrance-3f25357c29",
      "dogwood-den/13-living-room-70e03ca09f",
      "dogwood-den/15-living-room-eba1d617f7",
      "dogwood-den/16-shared-bbq-38bd719028",
      "dogwood-den/17-living-room-spiral-stairs-a758fe22c0",
      "shared/aerial-property-266dc30668",
      "shared/shared-picnic-area-19118ec192",
      "dogwood-den/20-workspace-desk-cfa2bd5495",
      "shared/fire-pit-area-48a28f1ed7",
      "shared/creek-waterfall-51a1a70bd8",
      "shared/shared-game-room-73a528be6b",
      "shared/deck-table-setting-659ef9c82a",
      "shared/shared-game-room-pool-table-c4d2ca77fe",
      "shared/kitchen-shelves-ca38ade01d",
      "shared/exterior-snow-590b3220d4",
      "shared/hot-plate-cooktop-930424909e",
      "shared/coffee-station-77aa8f39dd",
      "shared/combi-cooker-5c54fa6b72",
      "shared/combi-cooker-352095eec3",
      "shared/hot-plate-cooktop-47a79a9074",
      "dogwood-den/33-welcome-sign-5c7c8cbedf"
    ],
    "tour": {
      "Living Room": [
        "dogwood-den/02-living-room-aframe-windows-afd33aa55d",
        "dogwood-den/03-living-room-de0448099c",
        "dogwood-den/13-living-room-70e03ca09f",
        "dogwood-den/15-living-room-eba1d617f7",
        "dogwood-den/17-living-room-spiral-stairs-a758fe22c0",
        "dogwood-den/20-workspace-desk-cfa2bd5495"
      ],
      "Bedrooms": [
        "shared/bedroom-queen-220128294d",
        "shared/loft-bedroom-windows-e6cdb815cf",
        "shared/bedroom-single-bed-3d5d550361",
        "shared/bedroom-2-twin-beds-88f9fc9c2c"
      ],
      "Kitchen & Dining": [
        "shared/kitchen-dfb3044295",
        "dogwood-den/14-living-room-kitchen-abc0b8aaf1",
        "shared/kitchen-shelves-ca38ade01d",
        "shared/hot-plate-cooktop-930424909e",
        "shared/coffee-station-77aa8f39dd",
        "shared/combi-cooker-5c54fa6b72",
        "shared/combi-cooker-352095eec3",
        "shared/hot-plate-cooktop-47a79a9074"
      ],
      "Bathroom": [
        "shared/bathroom-e84640c1bc"
      ],
      "Outdoor & Deck": [
        "shared/covered-deck-a763b4ec2a",
        "shared/deck-table-setting-659ef9c82a"
      ],
      "Property Grounds": [
        "shared/exterior-snow-c8b44b2377",
        "dogwood-den/11-meadow-forest-view-97f5280fd6",
        "shared/property-entrance-3f25357c29",
        "dogwood-den/16-shared-bbq-38bd719028",
        "shared/aerial-property-266dc30668",
        "shared/shared-picnic-area-19118ec192",
        "shared/fire-pit-area-48a28f1ed7",
        "shared/creek-waterfall-51a1a70bd8",
        "shared/shared-game-room-73a528be6b",
        "shared/shared-game-room-pool-table-c4d2ca77fe",
        "shared/exterior-snow-590b3220d4",
        "dogwood-den/33-welcome-sign-5c7c8cbedf"
      ]
    },
    "allPhotoKeys": [
      "shared/exterior-snow-c8b44b2377",
      "dogwood-den/02-living-room-aframe-windows-afd33aa55d",
      "dogwood-den/03-living-room-de0448099c",
      "shared/bedroom-queen-220128294d",
      "shared/loft-bedroom-windows-e6cdb815cf",
      "shared/bedroom-single-bed-3d5d550361",
      "shared/bedroom-2-twin-beds-88f9fc9c2c",
      "shared/covered-deck-a763b4ec2a",
      "shared/kitchen-dfb3044295",
      "shared/bathroom-e84640c1bc",
      "dogwood-den/11-meadow-forest-view-97f5280fd6",
      "shared/property-entrance-3f25357c29",
      "dogwood-den/13-living-room-70e03ca09f",
      "dogwood-den/14-living-room-kitchen-abc0b8aaf1",
      "dogwood-den/15-living-room-eba1d617f7",
      "dogwood-den/16-shared-bbq-38bd719028",
      "dogwood-den/17-living-room-spiral-stairs-a758fe22c0",
      "shared/aerial-property-266dc30668",
      "shared/shared-picnic-area-19118ec192",
      "dogwood-den/20-workspace-desk-cfa2bd5495",
      "shared/fire-pit-area-48a28f1ed7",
      "shared/creek-waterfall-51a1a70bd8",
      "shared/shared-game-room-73a528be6b",
      "shared/deck-table-setting-659ef9c82a",
      "shared/shared-game-room-pool-table-c4d2ca77fe",
      "shared/kitchen-shelves-ca38ade01d",
      "shared/exterior-snow-590b3220d4",
      "shared/hot-plate-cooktop-930424909e",
      "shared/coffee-station-77aa8f39dd",
      "shared/combi-cooker-5c54fa6b72",
      "shared/combi-cooker-352095eec3",
      "shared/hot-plate-cooktop-47a79a9074",
      "dogwood-den/33-welcome-sign-5c7c8cbedf"
    ]
  },
  "post-oak-perch-cozy-forest-a-frame-near-bentonville": {
    "heroKey": "post-oak-perch/03-dining-area-3109665e20",
    "mosaicKeys": [
      "post-oak-perch/03-dining-area-3109665e20",
      "post-oak-perch/10-living-room-dining-b13dd095c2",
      "post-oak-perch/06-living-room-75bc0a4de2",
      "post-oak-perch/02-living-room-aframe-windows-63a041b057",
      "shared/bedroom-queen-f02cadbc0a"
    ],
    "carouselKeys": [
      "post-oak-perch/03-dining-area-3109665e20",
      "post-oak-perch/10-living-room-dining-b13dd095c2",
      "shared/bedroom-queen-f02cadbc0a",
      "post-oak-perch/01-exterior-snow-3cf69d5d80",
      "post-oak-perch/02-living-room-aframe-windows-63a041b057",
      "shared/bedroom-queen-220128294d",
      "shared/loft-bedroom-windows-4b0ce3fb6c",
      "post-oak-perch/06-living-room-75bc0a4de2",
      "post-oak-perch/08-kitchen-2b456c687d",
      "shared/bathroom-e84640c1bc",
      "shared/balcony-1ce1cb42fd",
      "shared/exterior-cabins-eff4d01bbc",
      "shared/exterior-snow-62d359e02b",
      "shared/exterior-snow-590b3220d4",
      "shared/aerial-property-266dc30668",
      "post-oak-perch/16-exterior-drone-37e61835f4",
      "shared/deck-table-setting-659ef9c82a",
      "shared/shared-bbq-afb4ade133",
      "shared/coffee-station-77aa8f39dd",
      "shared/combi-cooker-352095eec3",
      "shared/kitchen-shelves-ca38ade01d",
      "shared/hot-plate-cooktop-930424909e",
      "shared/hot-plate-cooktop-47a79a9074",
      "shared/fire-pit-area-48a28f1ed7",
      "post-oak-perch/25-creek-waterfall-4f5ca883ea",
      "shared/fall-colors-ce5e790027",
      "post-oak-perch/27-deck-table-setting-a049d6bec0",
      "shared/property-entrance-3f25357c29",
      "shared/shared-game-room-73a528be6b",
      "shared/shared-game-room-pool-table-c4d2ca77fe"
    ],
    "tour": {
      "Living Room": [
        "post-oak-perch/02-living-room-aframe-windows-63a041b057",
        "post-oak-perch/06-living-room-75bc0a4de2",
        "post-oak-perch/10-living-room-dining-b13dd095c2"
      ],
      "Bedrooms": [
        "shared/bedroom-queen-220128294d",
        "shared/loft-bedroom-windows-4b0ce3fb6c",
        "shared/bedroom-queen-f02cadbc0a"
      ],
      "Kitchen & Dining": [
        "post-oak-perch/03-dining-area-3109665e20",
        "post-oak-perch/08-kitchen-2b456c687d",
        "shared/coffee-station-77aa8f39dd",
        "shared/combi-cooker-352095eec3",
        "shared/kitchen-shelves-ca38ade01d",
        "shared/hot-plate-cooktop-930424909e",
        "shared/hot-plate-cooktop-47a79a9074"
      ],
      "Bathroom": [
        "shared/bathroom-e84640c1bc"
      ],
      "Outdoor & Deck": [
        "shared/balcony-1ce1cb42fd",
        "shared/deck-table-setting-659ef9c82a",
        "post-oak-perch/27-deck-table-setting-a049d6bec0"
      ],
      "Property Grounds": [
        "post-oak-perch/01-exterior-snow-3cf69d5d80",
        "shared/exterior-cabins-eff4d01bbc",
        "shared/exterior-snow-62d359e02b",
        "shared/exterior-snow-590b3220d4",
        "shared/aerial-property-266dc30668",
        "post-oak-perch/16-exterior-drone-37e61835f4",
        "shared/shared-bbq-afb4ade133",
        "shared/fire-pit-area-48a28f1ed7",
        "post-oak-perch/25-creek-waterfall-4f5ca883ea",
        "shared/fall-colors-ce5e790027",
        "shared/property-entrance-3f25357c29",
        "shared/shared-game-room-73a528be6b",
        "shared/shared-game-room-pool-table-c4d2ca77fe"
      ]
    },
    "allPhotoKeys": [
      "post-oak-perch/01-exterior-snow-3cf69d5d80",
      "post-oak-perch/02-living-room-aframe-windows-63a041b057",
      "post-oak-perch/03-dining-area-3109665e20",
      "shared/bedroom-queen-220128294d",
      "shared/loft-bedroom-windows-4b0ce3fb6c",
      "post-oak-perch/06-living-room-75bc0a4de2",
      "shared/bedroom-queen-f02cadbc0a",
      "post-oak-perch/08-kitchen-2b456c687d",
      "shared/bathroom-e84640c1bc",
      "post-oak-perch/10-living-room-dining-b13dd095c2",
      "shared/balcony-1ce1cb42fd",
      "shared/exterior-cabins-eff4d01bbc",
      "shared/exterior-snow-62d359e02b",
      "shared/exterior-snow-590b3220d4",
      "shared/aerial-property-266dc30668",
      "post-oak-perch/16-exterior-drone-37e61835f4",
      "shared/deck-table-setting-659ef9c82a",
      "shared/shared-bbq-afb4ade133",
      "shared/coffee-station-77aa8f39dd",
      "shared/combi-cooker-352095eec3",
      "shared/kitchen-shelves-ca38ade01d",
      "shared/hot-plate-cooktop-930424909e",
      "shared/hot-plate-cooktop-47a79a9074",
      "shared/fire-pit-area-48a28f1ed7",
      "post-oak-perch/25-creek-waterfall-4f5ca883ea",
      "shared/fall-colors-ce5e790027",
      "post-oak-perch/27-deck-table-setting-a049d6bec0",
      "shared/property-entrance-3f25357c29",
      "shared/shared-game-room-73a528be6b",
      "shared/shared-game-room-pool-table-c4d2ca77fe"
    ]
  },
  "running-spring-retreat-cozy-forest-a-frame-near-bentonville": {
    "heroKey": "running-spring-retreat/04-living-dining-fa1e2a45b9",
    "mosaicKeys": [
      "running-spring-retreat/04-living-dining-fa1e2a45b9",
      "running-spring-retreat/06-living-room-kitchen-e4e8962dea",
      "running-spring-retreat/12-balcony-9ea26912d0",
      "running-spring-retreat/02-exterior-summer-44a20c1794",
      "shared/bedroom-queen-f02cadbc0a"
    ],
    "carouselKeys": [
      "running-spring-retreat/04-living-dining-fa1e2a45b9",
      "running-spring-retreat/06-living-room-kitchen-e4e8962dea",
      "shared/bedroom-queen-f02cadbc0a",
      "running-spring-retreat/01-exterior-snow-329e48656b",
      "running-spring-retreat/02-exterior-summer-44a20c1794",
      "running-spring-retreat/03-meadow-forest-view-1ae2565e86",
      "shared/property-entrance-cd23dd0b3b",
      "shared/bedroom-queen-220128294d",
      "running-spring-retreat/08-loft-bedroom-windows-4fb375519f",
      "shared/kitchen-dfb3044295",
      "running-spring-retreat/11-dining-area-88139fb16d",
      "running-spring-retreat/12-balcony-9ea26912d0",
      "running-spring-retreat/13-bathroom-568a2491d9",
      "shared/shared-bbq-afb4ade133",
      "shared/shared-picnic-area-e8040cc555",
      "shared/shared-fire-pit-bbq-5d60fcc248",
      "running-spring-retreat/17-shared-picnic-area-guests-9aa0732b2b",
      "shared/deck-table-setting-659ef9c82a",
      "shared/exterior-snow-62d359e02b",
      "shared/exterior-snow-590b3220d4",
      "shared/aerial-property-266dc30668",
      "shared/coffee-station-f7433caed5",
      "running-spring-retreat/23-combi-cooker-4fe726e2c8",
      "shared/shared-game-room-pool-table-c4d2ca77fe",
      "shared/combi-cooker-8ea0b78951",
      "shared/hot-plate-cooktop-e267f58205",
      "running-spring-retreat/27-kitchen-shelves-cc1275c05a",
      "running-spring-retreat/28-kitchen-dishes-shelf-8f1db592d3",
      "shared/shared-game-room-73a528be6b"
    ],
    "tour": {
      "Living Room": [
        "running-spring-retreat/04-living-dining-fa1e2a45b9",
        "running-spring-retreat/06-living-room-kitchen-e4e8962dea"
      ],
      "Bedrooms": [
        "shared/bedroom-queen-220128294d",
        "running-spring-retreat/08-loft-bedroom-windows-4fb375519f",
        "shared/bedroom-queen-f02cadbc0a"
      ],
      "Kitchen & Dining": [
        "shared/kitchen-dfb3044295",
        "running-spring-retreat/11-dining-area-88139fb16d",
        "shared/coffee-station-f7433caed5",
        "running-spring-retreat/23-combi-cooker-4fe726e2c8",
        "shared/combi-cooker-8ea0b78951",
        "shared/hot-plate-cooktop-e267f58205",
        "running-spring-retreat/27-kitchen-shelves-cc1275c05a",
        "running-spring-retreat/28-kitchen-dishes-shelf-8f1db592d3"
      ],
      "Bathroom": [
        "running-spring-retreat/13-bathroom-568a2491d9"
      ],
      "Outdoor & Deck": [
        "running-spring-retreat/12-balcony-9ea26912d0",
        "shared/deck-table-setting-659ef9c82a"
      ],
      "Property Grounds": [
        "running-spring-retreat/01-exterior-snow-329e48656b",
        "running-spring-retreat/02-exterior-summer-44a20c1794",
        "running-spring-retreat/03-meadow-forest-view-1ae2565e86",
        "shared/property-entrance-cd23dd0b3b",
        "shared/shared-bbq-afb4ade133",
        "shared/shared-picnic-area-e8040cc555",
        "shared/shared-fire-pit-bbq-5d60fcc248",
        "running-spring-retreat/17-shared-picnic-area-guests-9aa0732b2b",
        "shared/exterior-snow-62d359e02b",
        "shared/exterior-snow-590b3220d4",
        "shared/aerial-property-266dc30668",
        "shared/shared-game-room-pool-table-c4d2ca77fe",
        "shared/shared-game-room-73a528be6b"
      ]
    },
    "allPhotoKeys": [
      "running-spring-retreat/01-exterior-snow-329e48656b",
      "running-spring-retreat/02-exterior-summer-44a20c1794",
      "running-spring-retreat/03-meadow-forest-view-1ae2565e86",
      "running-spring-retreat/04-living-dining-fa1e2a45b9",
      "shared/property-entrance-cd23dd0b3b",
      "running-spring-retreat/06-living-room-kitchen-e4e8962dea",
      "shared/bedroom-queen-220128294d",
      "running-spring-retreat/08-loft-bedroom-windows-4fb375519f",
      "shared/bedroom-queen-f02cadbc0a",
      "shared/kitchen-dfb3044295",
      "running-spring-retreat/11-dining-area-88139fb16d",
      "running-spring-retreat/12-balcony-9ea26912d0",
      "running-spring-retreat/13-bathroom-568a2491d9",
      "shared/shared-bbq-afb4ade133",
      "shared/shared-picnic-area-e8040cc555",
      "shared/shared-fire-pit-bbq-5d60fcc248",
      "running-spring-retreat/17-shared-picnic-area-guests-9aa0732b2b",
      "shared/deck-table-setting-659ef9c82a",
      "shared/exterior-snow-62d359e02b",
      "shared/exterior-snow-590b3220d4",
      "shared/aerial-property-266dc30668",
      "shared/coffee-station-f7433caed5",
      "running-spring-retreat/23-combi-cooker-4fe726e2c8",
      "shared/shared-game-room-pool-table-c4d2ca77fe",
      "shared/combi-cooker-8ea0b78951",
      "shared/hot-plate-cooktop-e267f58205",
      "running-spring-retreat/27-kitchen-shelves-cc1275c05a",
      "running-spring-retreat/28-kitchen-dishes-shelf-8f1db592d3",
      "shared/shared-game-room-73a528be6b"
    ]
  },
  "white-oak-haven-cozy-forest-a-frame-near-bentonville": {
    "heroKey": "white-oak-haven/17-exterior-balcony-55a4dd3fe1",
    "mosaicKeys": [
      "white-oak-haven/17-exterior-balcony-55a4dd3fe1",
      "white-oak-haven/02-living-room-aframe-windows-049cf3e8f9",
      "white-oak-haven/13-living-room-fae19731cb",
      "white-oak-haven/04-bedroom-loft-queen-d196892ee6",
      "white-oak-haven/08-bedroom-twin-beds-cc31d247b7"
    ],
    "carouselKeys": [
      "white-oak-haven/17-exterior-balcony-55a4dd3fe1",
      "white-oak-haven/02-living-room-aframe-windows-049cf3e8f9",
      "white-oak-haven/08-bedroom-twin-beds-cc31d247b7",
      "white-oak-haven/01-exterior-snow-d43cafa982",
      "white-oak-haven/03-dining-area-b72404c713",
      "white-oak-haven/04-bedroom-loft-queen-d196892ee6",
      "shared/loft-bedroom-windows-e6cdb815cf",
      "shared/kitchen-dfb3044295",
      "shared/bathroom-e84640c1bc",
      "white-oak-haven/09-bedroom-2-twin-beds-ae3d9af1d4",
      "white-oak-haven/10-balcony-713b14c160",
      "white-oak-haven/11-fire-pit-area-70a18bf1cc",
      "white-oak-haven/12-shared-bbq-95f4562bf1",
      "white-oak-haven/13-living-room-fae19731cb",
      "shared/property-entrance-cd23dd0b3b",
      "shared/exterior-cabins-eff4d01bbc",
      "shared/fall-colors-ce5e790027",
      "shared/aerial-property-266dc30668",
      "white-oak-haven/19-creek-waterfall-06a0a71b25",
      "shared/shared-fire-pit-bbq-5d60fcc248",
      "shared/coffee-station-f7433caed5",
      "shared/hot-plate-cooktop-e267f58205",
      "shared/combi-cooker-8ea0b78951",
      "shared/shared-game-room-pool-table-c4d2ca77fe",
      "shared/shared-game-room-73a528be6b",
      "white-oak-haven/26-shared-picnic-area-d4b5bc348a",
      "shared/exterior-snow-c8b44b2377"
    ],
    "tour": {
      "Living Room": [
        "white-oak-haven/02-living-room-aframe-windows-049cf3e8f9",
        "white-oak-haven/13-living-room-fae19731cb"
      ],
      "Bedrooms": [
        "white-oak-haven/04-bedroom-loft-queen-d196892ee6",
        "shared/loft-bedroom-windows-e6cdb815cf",
        "white-oak-haven/08-bedroom-twin-beds-cc31d247b7",
        "white-oak-haven/09-bedroom-2-twin-beds-ae3d9af1d4"
      ],
      "Kitchen & Dining": [
        "white-oak-haven/03-dining-area-b72404c713",
        "shared/kitchen-dfb3044295",
        "shared/coffee-station-f7433caed5",
        "shared/hot-plate-cooktop-e267f58205",
        "shared/combi-cooker-8ea0b78951"
      ],
      "Bathroom": [
        "shared/bathroom-e84640c1bc"
      ],
      "Outdoor & Deck": [
        "white-oak-haven/10-balcony-713b14c160",
        "white-oak-haven/17-exterior-balcony-55a4dd3fe1"
      ],
      "Property Grounds": [
        "white-oak-haven/01-exterior-snow-d43cafa982",
        "white-oak-haven/11-fire-pit-area-70a18bf1cc",
        "white-oak-haven/12-shared-bbq-95f4562bf1",
        "shared/property-entrance-cd23dd0b3b",
        "shared/exterior-cabins-eff4d01bbc",
        "shared/fall-colors-ce5e790027",
        "shared/aerial-property-266dc30668",
        "white-oak-haven/19-creek-waterfall-06a0a71b25",
        "shared/shared-fire-pit-bbq-5d60fcc248",
        "shared/shared-game-room-pool-table-c4d2ca77fe",
        "shared/shared-game-room-73a528be6b",
        "white-oak-haven/26-shared-picnic-area-d4b5bc348a",
        "shared/exterior-snow-c8b44b2377"
      ]
    },
    "allPhotoKeys": [
      "white-oak-haven/01-exterior-snow-d43cafa982",
      "white-oak-haven/02-living-room-aframe-windows-049cf3e8f9",
      "white-oak-haven/03-dining-area-b72404c713",
      "white-oak-haven/04-bedroom-loft-queen-d196892ee6",
      "shared/loft-bedroom-windows-e6cdb815cf",
      "shared/kitchen-dfb3044295",
      "shared/bathroom-e84640c1bc",
      "white-oak-haven/08-bedroom-twin-beds-cc31d247b7",
      "white-oak-haven/09-bedroom-2-twin-beds-ae3d9af1d4",
      "white-oak-haven/10-balcony-713b14c160",
      "white-oak-haven/11-fire-pit-area-70a18bf1cc",
      "white-oak-haven/12-shared-bbq-95f4562bf1",
      "white-oak-haven/13-living-room-fae19731cb",
      "shared/property-entrance-cd23dd0b3b",
      "shared/exterior-cabins-eff4d01bbc",
      "shared/fall-colors-ce5e790027",
      "white-oak-haven/17-exterior-balcony-55a4dd3fe1",
      "shared/aerial-property-266dc30668",
      "white-oak-haven/19-creek-waterfall-06a0a71b25",
      "shared/shared-fire-pit-bbq-5d60fcc248",
      "shared/coffee-station-f7433caed5",
      "shared/hot-plate-cooktop-e267f58205",
      "shared/combi-cooker-8ea0b78951",
      "shared/shared-game-room-pool-table-c4d2ca77fe",
      "shared/shared-game-room-73a528be6b",
      "white-oak-haven/26-shared-picnic-area-d4b5bc348a",
      "shared/exterior-snow-c8b44b2377"
    ]
  }
};
