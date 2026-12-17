/**
 * Swad Family Restaurant: slug: swad  (DEMO, restaurant)
 * The menu of PocketLink's own demo restaurant.
 */
export const swadConfig = {
  "slug": "swad",
  "businessType": "restaurant",
  "category": "Restaurant",
  "businessName": "Swad Family Restaurant",
  "name": "Swad Family Restaurant",
  "tagline": "Veg & non-veg · Navi Peth, Solapur",
  "logo": null,
  "logoEmoji": "🍽️",
  "coverImage": "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1200&q=80",
  "address": "Navi Peth, Solapur",
  "city": "Solapur",
  "state": "Maharashtra",
  "theme": {
    "accent": "#f59e0b",
    "primary": "#ea580c",
    "accentDark": "#d97706",
    "primaryDark": "#c2410c"
  },
  "cart": {
    "taxRate": 0,
    "taxInclusive": false,
    "shippingCharge": 30,
    "deliveryEstimate": "30–45 min",
    "freeShippingAbove": 499
  },
  "plan": "premium",
  "categories": [
    {
      "id": "all",
      "emoji": "🍽️",
      "label": "All"
    },
    {
      "id": "starters",
      "emoji": "🥗",
      "label": "Starters"
    },
    {
      "id": "mains",
      "emoji": "🍛",
      "label": "Main course"
    },
    {
      "id": "biryani",
      "emoji": "🍚",
      "label": "Biryani & Rice"
    },
    {
      "id": "breads",
      "emoji": "🫓",
      "label": "Breads"
    },
    {
      "id": "thali",
      "emoji": "🍽️",
      "label": "Thali"
    },
    {
      "id": "desserts",
      "emoji": "🍨",
      "label": "Desserts"
    },
    {
      "id": "drinks",
      "emoji": "🥤",
      "label": "Drinks"
    }
  ],
  "features": [
    {
      "desc": "Cooked to order",
      "emoji": "🍳",
      "title": "Freshly Made"
    },
    {
      "desc": "Hot & on time",
      "emoji": "🛵",
      "title": "Home Delivery"
    },
    {
      "desc": "Pick up & go",
      "emoji": "🥡",
      "title": "Takeaway"
    },
    {
      "desc": "Quality first",
      "emoji": "🌿",
      "title": "Pure Ingredients"
    }
  ],
  "products": [
    {
      "id": 1,
      "name": "Paneer Tikka",
      "category": "starters",
      "price": 240,
      "unit": "serves 2",
      "foodType": "veg",
      "badge": "Bestseller",
      "description": "Char-grilled paneer with capsicum and onion, mint chutney.",
      "image": "https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?w=600&q=80"
    },
    {
      "id": 2,
      "name": "Samosa (2 pcs)",
      "category": "starters",
      "price": 60,
      "unit": "per plate",
      "foodType": "veg",
      "description": "Crisp and hot, with green chutney.",
      "image": "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&q=80"
    },
    {
      "id": 3,
      "name": "Medu Vada (2 pcs)",
      "category": "starters",
      "price": 90,
      "unit": "per plate",
      "foodType": "veg",
      "description": "Crisp lentil vadas with coconut chutney and sambar.",
      "image": "https://images.unsplash.com/photo-1624374053855-39a5a1a41402?w=600&q=80"
    },
    {
      "id": 4,
      "name": "Chicken 65",
      "category": "starters",
      "price": 260,
      "unit": "per plate",
      "foodType": "nonveg",
      "description": "Spicy fried chicken with curry leaves.",
      "image": "https://images.unsplash.com/photo-1566918214014-a3b3e0132267?w=600&q=80"
    },
    {
      "id": 5,
      "name": "Paneer Butter Masala",
      "category": "mains",
      "price": 230,
      "unit": "per plate",
      "foodType": "veg",
      "description": "Creamy tomato gravy.",
      "image": "https://images.unsplash.com/photo-1631452180539-96aca7d48617?w=600&q=80"
    },
    {
      "id": 6,
      "name": "Dal Tadka",
      "category": "mains",
      "price": 160,
      "unit": "per plate",
      "foodType": "veg",
      "image": "https://images.unsplash.com/photo-1630409349416-24884761a307?w=600&q=80"
    },
    {
      "id": 7,
      "name": "Chicken Kolhapuri",
      "category": "mains",
      "price": 290,
      "unit": "per plate",
      "foodType": "nonveg",
      "description": "Hot Kolhapuri masala. Spicy.",
      "image": "https://images.unsplash.com/photo-1742599361539-f096753d1100?w=600&q=80"
    },
    {
      "id": 8,
      "name": "Egg Curry",
      "category": "mains",
      "price": 180,
      "unit": "per plate",
      "foodType": "egg",
      "image": "https://images.unsplash.com/photo-1780704664094-1595bf7c9a46?w=600&q=80"
    },
    {
      "id": 9,
      "name": "Veg Biryani",
      "category": "biryani",
      "price": 150,
      "unit": "per plate",
      "foodType": "veg",
      "description": "Basmati rice and vegetables, with raita.",
      "variants": {
        "label": "Size",
        "options": [
          {
            "name": "Half",
            "price": 150
          },
          {
            "name": "Full",
            "price": 260
          }
        ]
      },
      "image": "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=600&q=80"
    },
    {
      "id": 10,
      "name": "Chicken Biryani",
      "category": "biryani",
      "price": 190,
      "unit": "per plate",
      "foodType": "nonveg",
      "description": "Dum biryani with raita.",
      "variants": {
        "label": "Size",
        "options": [
          {
            "name": "Half",
            "price": 190
          },
          {
            "name": "Full",
            "price": 320
          }
        ]
      },
      "image": "https://images.unsplash.com/photo-1589302168068-964664d93dc0?w=600&q=80"
    },
    {
      "id": 11,
      "name": "Jeera Rice",
      "category": "biryani",
      "price": 140,
      "unit": "per plate",
      "foodType": "veg",
      "image": "https://images.unsplash.com/photo-1536304993881-ff6e9eefa2a6?w=600&q=80"
    },
    {
      "id": 12,
      "name": "Butter Roti",
      "category": "breads",
      "price": 30,
      "unit": "per piece",
      "foodType": "veg",
      "image": "https://images.unsplash.com/photo-1600935926387-12d9b03066f0?w=600&q=80"
    },
    {
      "id": 13,
      "name": "Garlic Naan",
      "category": "breads",
      "price": 60,
      "unit": "per piece",
      "foodType": "veg",
      "image": "https://images.unsplash.com/photo-1756821752957-00bfcadc3748?w=600&q=80"
    },
    {
      "id": 14,
      "name": "Jowar Bhakri",
      "category": "breads",
      "price": 25,
      "unit": "per piece",
      "foodType": "veg",
      "description": "Solapur style.",
      "image": "https://images.unsplash.com/photo-1763951719324-d1ff7eff0f7b?w=600&q=80"
    },
    {
      "id": 15,
      "name": "Special Veg Thali",
      "category": "thali",
      "price": 220,
      "unit": "per plate",
      "foodType": "veg",
      "badge": "Most ordered",
      "description": "2 sabzi, dal, 3 chapati, rice, papad and a sweet.",
      "image": "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=600&q=80"
    },
    {
      "id": 16,
      "name": "Gulab Jamun (2 pcs)",
      "category": "desserts",
      "price": 70,
      "unit": "per plate",
      "foodType": "veg",
      "image": "https://images.unsplash.com/photo-1593701461250-d7b22dfd3a77?w=600&q=80"
    },
    {
      "id": 17,
      "name": "Tiramisu",
      "category": "desserts",
      "price": 150,
      "unit": "per plate",
      "foodType": "egg",
      "description": "Coffee, cream and cocoa.",
      "image": "https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?w=600&q=80"
    },
    {
      "id": 18,
      "name": "Masala Chaas",
      "category": "drinks",
      "price": 40,
      "unit": "per glass",
      "foodType": "veg",
      "image": "https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&q=80"
    },
    {
      "id": 19,
      "name": "Fresh Lime Soda",
      "category": "drinks",
      "price": 60,
      "unit": "per glass",
      "foodType": "veg",
      "image": "https://images.unsplash.com/photo-1507281549113-040fcfef650e?w=600&q=80"
    },
    {
      "id": 20,
      "name": "Cold Coffee",
      "category": "drinks",
      "price": 90,
      "unit": "per glass",
      "foodType": "veg",
      "image": "https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?w=600&q=80"
    }
  ]
};
