import { describe, expect, it } from "vitest";
import { categoriesOf, isHeavy, mainClass, packageTitle, vehicleTypes } from "./licence";

describe("licence categories", () => {
  it("packages from before categories use their class's", () => {
    expect(categoriesOf({ cls: "A" })).toEqual(["A1", "A"]);
    expect(categoriesOf({ cls: "C" })).toEqual(["C1"]);
    expect(categoriesOf({ cls: "B", categories: ["A", "B", "A1"] })).toEqual(["A1", "A", "B"]);
  });

  it("the main vehicle and every vehicle lessons can be booked in", () => {
    expect(mainClass(["A1", "A", "B"])).toBe("B");
    expect(mainClass(["D1", "D"])).toBe("C");
    expect(mainClass(["G1", "J"])).toBeNull();
    expect(vehicleTypes({ cls: "B", categories: ["A1", "A", "B"] })).toEqual(["B", "A"]);
    expect(isHeavy({ cls: "C", categories: ["C1"] })).toBe(true);
    expect(isHeavy({ cls: "B", categories: ["B", "B1"] })).toBe(false);
  });

  it("names packages the way people say them", () => {
    expect(packageTitle({ cls: "B", categories: ["A1", "A", "B"] })).toBe("Car + Motorcycle");
    expect(packageTitle({ cls: "B1" })).toBe("Three-wheeler");
    expect(packageTitle({ cls: "C", categories: ["D1", "D"] })).toBe("Light bus + Bus");
    expect(packageTitle({ cls: "C", categories: ["C1"] })).toBe("Light lorry");
  });
});
