/** Fleet: training vehicles and their legal documents. Public API for other modules. */
import type { LocalDate } from '@js-joda/core';
import type { VehicleClass } from '../shared/domain/domain.js';

/** Field names match the frontend's Vehicle type. */
export interface VehicleView {
  id: string;
  schoolId: string;
  branchId: string;
  reg: string;
  model: string;
  cls: VehicleClass;
  transmission: string;
  revenueExpiry: LocalDate | null;
  insuranceExpiry: LocalDate | null;
  emissionExpiry: LocalDate | null;
  status: string;
  /** Why it is under maintenance, and since when (null when active). */
  maintenanceReason: string | null;
  maintenanceSince: LocalDate | null;
}

export abstract class Fleet {
  abstract ofSchool(schoolId: string): Promise<VehicleView[]>;
  abstract byId(vehicleId: string): Promise<VehicleView | null>;
  /** Locks the vehicle row until the transaction ends (booking). */
  abstract lock(vehicleId: string): Promise<void>;
  /** Takes the vehicle out of the fleet for good (status `retired`). The caller checks it has no upcoming lessons. */
  abstract retire(schoolId: string, vehicleId: string): Promise<void>;
}
