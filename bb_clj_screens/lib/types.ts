// Types for the captured Next.js page data (data/catalogue.json)

/** Plan names come from the active journey catalogue (DV: Essential/Enhanced/Extra, BB: Essential/Enhanced/Pro). */
export type PlanType = string;

export interface Price {
  attributes: Record<string, string>;
  currency: "GBP";
  oneOffPrice: number;
  recurringPrice: number;
}

export interface Plan {
  type: PlanType;
  productCode: string;
  description: string;
  imageUrl: string;
  prices: Price[];
  minQuantity: number;
}

export interface Product {
  productCode: string;
  type: string;
  description: string | null;
  imageUrl?: string;
  prices: Price[];
}

export interface SubCategory { subCategoryName: string; products: Product[] }
export interface Category { categoryName: string; subCategories: SubCategory[] }

export interface TextStyle { text: string; size: number; weight: number; color: string }
export interface FeatureItem { description: TextStyle; heading: TextStyle | null }
export interface MoreDetails {
  price: number;
  moreDetails: {
    featuresSummary: TextStyle;
    featuresList: { featuresListHeading: TextStyle; featureListItems: FeatureItem[] }[];
  };
}

export interface Catalogue {
  plans: Plan[];
  equipmentPrices: Price[];
  additionalNo: { productCode: string; maxQuantity: number; minQuantity: number; prices: Price[] };
  addOns: Category[];
  moreDetailsModalData: Record<string, MoreDetails>;
  addOnsDetails: {
    title: string;
    description: { plaintext: string };
    phone: { description: { plaintext: string } };
    webExBasicsForExtra: { description: { plaintext: string } };
    addonsConstant: Record<string, string>;
  };
}

export type CompanySize = "1-10" | "11+";
