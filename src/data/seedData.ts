import { Patient, StockItem } from '../types/clinic';

export const COMMON_POTENCIES = ['6', '30', '200', '1M', '10M', 'Q', 'CM', 'Syrup', 'Tablets'] as const;

export const INITIAL_PATIENTS: Patient[] = [];

export const INITIAL_STOCK: StockItem[] = [];
