import type { PartCondition, RfqStatus } from '@app/shared';

export interface Option {
  id: string;
  nameAr: string;
}
export interface CarModelOption extends Option {
  yearFrom: number;
  yearTo: number | null;
}
export interface CategoryOption extends Option {
  partNames: { id: string; nameAr: string; synonyms: string[] }[];
}

export interface Me {
  id: string;
  role: string;
  phone: string | null;
  email: string | null;
  supplierId: string | null;
}

export interface RfqSummary {
  id: string;
  code: string;
  status: RfqStatus;
  car: string;
  city: string;
  itemsCount: number;
  offersCount: number;
  createdAt: string;
}

export interface OfferView {
  id: string;
  code: string;
  status: string;
  itemsTotal: number;
  deliveryAvailable: boolean;
  deliveryFee: number;
  deliveryDays: number | null;
  total: number;
  warrantyMonths: number;
  vatRegistered: boolean;
  validUntil: string;
  expired: boolean;
  note: string | null;
  openFee: number;
  lines: {
    rfqItemId: string;
    condition: PartCondition;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }[];
}

export interface RfqDetail {
  id: string;
  code: string;
  status: RfqStatus;
  car: { make: string; model: string; year: number; vin: string | null };
  city: string;
  expiresAt: string;
  items: { id: string; category: string; description: string; quantity: number }[];
  selectedOfferId: string | null;
  offers: OfferView[];
  supplier: {
    name: string;
    phone: string;
    city: string;
    address: string | null;
    location: { lat: number; lng: number } | null;
  } | null;
}

export interface InboxRfq {
  rfqId: string;
  code: string;
  city: string;
  car: string;
  expiresAt: string;
  items: { id: string; category: string; description: string; quantity: number }[];
}
