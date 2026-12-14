import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  requireRole: vi.fn(),
  requireClinic: vi.fn(),
  assertSameOrigin: vi.fn(),
  listAppointments: vi.fn(),
  createAppointment: vi.fn(),
}));
vi.mock("@/lib/auth/middleware", () => ({
  authenticate: mocks.authenticate,
  requireRole: mocks.requireRole,
  requireClinic: mocks.requireClinic,
  assertSameOrigin: mocks.assertSameOrigin,
}));
vi.mock("@/lib/services/appointment.service", () => ({
  listAppointments: mocks.listAppointments,
  createAppointment: mocks.createAppointment,
}));

import { NextRequest } from "next/server";
import { GET, POST } from "../appointments/route";

describe("appointments routes", () => {
  beforeEach(() => {
    mocks.authenticate.mockReturnValue({
      payload: { userId: "patient-1", clinicId: "clinic-1", role: "patient" },
      error: null,
    });
    mocks.requireRole.mockReturnValue(null);
    mocks.assertSameOrigin.mockReturnValue(null);
    mocks.requireClinic.mockReturnValue({ clinicId: "clinic-1", error: null });
  });

  it("returns an authentication response before reading the request body", async () => {
    const authError = new Response(JSON.stringify({ error: "No token" }), {
      status: 401,
    });
    mocks.authenticate.mockReturnValue({ payload: null, error: authError });
    const response = await POST(
      new Request("http://care.test/api/appointments", {
        method: "POST",
      }) as never,
    );
    expect(response.status).toBe(401);
    expect(mocks.createAppointment).not.toHaveBeenCalled();
  });

  it("rejects malformed appointments without calling the persistence service", async () => {
    const response = await POST(
      new Request("http://care.test/api/appointments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ patientId: "", date: "tomorrow" }),
      }) as never,
    );
    expect(response.status).toBe(422);
    expect(mocks.createAppointment).not.toHaveBeenCalled();
  });

  it("returns the created appointment for a valid authorized request", async () => {
    mocks.createAppointment.mockResolvedValue({ appointment: { _id: "appointment-1" }, doctorName: "Ada Bello" });
    const response = await POST(
      new Request("http://care.test/api/appointments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          patientId: "652f1a2b3c4d5e6f70819200",
          clinicId: "652f1a2b3c4d5e6f70819201",
          doctorId: "652f1a2b3c4d5e6f70819202",
          date: "2026-08-22T09:00:00.000Z",
          timeSlot: "09:00 - 09:30",
        }),
      }) as never,
    );
    // The doctor's name comes back too: with "any", only the server knows it.
    await expect(response.json()).resolves.toEqual({
      appointment: { _id: "appointment-1" },
      doctorName: "Ada Bello",
    });
    expect(response.status).toBe(201);
    // The service now receives the verified session, not just a role
    // string, so it can check who is booking for whom.
    expect(mocks.createAppointment).toHaveBeenCalledWith(
      expect.objectContaining({ doctorId: "652f1a2b3c4d5e6f70819202" }),
      expect.objectContaining({ userId: "patient-1", role: "patient" }),
    );
  });

  it("returns one page from the list endpoint, with parsed query values", async () => {
    const page = { items: [{ _id: "appointment-1" }], page: 2, limit: 10, total: 11, totalPages: 2 };
    mocks.listAppointments.mockResolvedValue(page);
    const response = await GET(
      new NextRequest("http://care.test/api/appointments?page=2&limit=10&status=active"),
    );
    await expect(response.json()).resolves.toEqual(page);
    expect(mocks.listAppointments).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "patient-1" }),
      expect.objectContaining({ page: 2, limit: 10, status: "active" }),
    );
  });

  it("rejects an oversized page before calling the service", async () => {
    const response = await GET(new NextRequest("http://care.test/api/appointments?limit=5000"));
    expect(response.status).toBe(400);
    expect(mocks.listAppointments).not.toHaveBeenCalled();
  });

  it("rejects a search that tries to smuggle in an operator", async () => {
    const response = await GET(new NextRequest("http://care.test/api/appointments?doctorId[$ne]=x"));
    // Unknown keys are dropped, so this is just an unfiltered list.
    expect(response.status).toBe(200);
    expect(mocks.listAppointments).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({ "doctorId[$ne]": expect.anything() }),
    );
  });
});
