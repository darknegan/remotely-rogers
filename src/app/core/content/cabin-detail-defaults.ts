/** Editable cabin-detail defaults (ratings, rules, standouts, amenities, sleeping). */
import type { CabinAmenityGroup } from './cabin-detail-types';

export interface CabinSleepingDefault {
  readonly name: string;
  readonly beds: string;
  readonly photoKey: string;
}

export interface CabinDetailDefaults {
  readonly routeSlug: string;
  readonly name: string;
  readonly airbnbRating: number;
  readonly airbnbRatingLabel: string;
  readonly airbnbReviewCount: number;
  readonly guestFavorite: boolean;
  /** Airbnb quality ranking shown in the header (not an amenity). */
  readonly qualityBadge: string | null;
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
    "qualityBadge": "Top 10% of homes",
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
    "qualityBadge": "Top 5% of homes",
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
    "qualityBadge": "Top 5% of homes",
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
        "photoKey": "dogwood-den/03-living-room-de0448099c"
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
    "qualityBadge": "Top 10% of homes",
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
    "qualityBadge": null,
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
    "qualityBadge": "Top 10% of homes",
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
