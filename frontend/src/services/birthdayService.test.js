import { test, expect, describe, vi, beforeEach } from "vitest";

// The axios instance is replaced wholesale. These tests are about the contract
// this module promises its callers, not about HTTP.
vi.mock("./api.js", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

const API = (await import("./api.js")).default;
const {
  getBirthdays,
  addBirthday,
  updateBirthday,
  deleteBirthday,
} = await import("./birthdayService.js");

beforeEach(() => {
  vi.clearAllMocks();
});

/** An axios-shaped rejection: a response arrived, and it was not a 2xx. */
const httpError = (status, data) =>
  Object.assign(new Error("Request failed"), { response: { status, data } });

/** An axios-shaped rejection with no response at all: it never arrived. */
const networkError = () => new Error("Network Error");

// ---------------------------------------------------------------------------
// The error contract.
//
// These used to throw an object literal — `throw { success: false, message }`.
// That has no stack, is not an instanceof Error, and silently dropped the
// `fields` map a 400 carries, which names which input was rejected and why.
// BirthdayModal reads `error.fields` to put a message next to the offending
// input, so dropping it meant the form could only ever show one message at the
// top and never point at what was wrong.
// ---------------------------------------------------------------------------
describe("the error contract", () => {
  const CALLS = [
    ["getBirthdays", () => getBirthdays(), "get", "Couldn't load your birthdays."],
    ["addBirthday", () => addBirthday({}), "post", "Couldn't save that birthday."],
    ["updateBirthday", () => updateBirthday("id", {}), "put", "Couldn't update that birthday."],
    ["deleteBirthday", () => deleteBirthday("id"), "delete", "Couldn't delete that birthday."],
  ];

  for (const [name, call, method, fallback] of CALLS) {
    test(`${name} throws a real Error, not an object literal`, async () => {
      API[method].mockRejectedValueOnce(httpError(500, {}));
      await expect(call()).rejects.toBeInstanceOf(Error);
    });

    test(`${name} falls back to its own message when the server sends none`, async () => {
      API[method].mockRejectedValueOnce(httpError(500, {}));
      await expect(call()).rejects.toThrow(fallback);
    });

    test(`${name} prefers the server's message when there is one`, async () => {
      API[method].mockRejectedValueOnce(
        httpError(409, { message: "That person is already saved." })
      );
      await expect(call()).rejects.toThrow("That person is already saved.");
    });

    test(`${name} carries the status code through`, async () => {
      API[method].mockRejectedValueOnce(httpError(403, {}));
      await expect(call()).rejects.toMatchObject({ status: 403 });
    });
  }

  test("a 400's fields map survives, so the form can point at the input", async () => {
    API.post.mockRejectedValueOnce(
      httpError(400, {
        message: "That didn't work.",
        fields: { name: "That name is too long.", birthdate: "Pick a date." },
      })
    );

    await expect(addBirthday({})).rejects.toMatchObject({
      status: 400,
      fields: { name: "That name is too long.", birthdate: "Pick a date." },
    });
  });

  test("fields is null rather than undefined when the server sends none", async () => {
    API.post.mockRejectedValueOnce(httpError(500, { message: "Boom" }));
    await expect(addBirthday({})).rejects.toMatchObject({ fields: null });
  });

  // "Check your connection and try again" is right for a request that never
  // arrived and useless for a 400, so the two have to be distinguishable.
  test("a request that never arrived is flagged as a network error", async () => {
    API.get.mockRejectedValueOnce(networkError());
    await expect(getBirthdays()).rejects.toMatchObject({
      isNetworkError: true,
      status: null,
    });
  });

  test("a request that arrived and was refused is NOT a network error", async () => {
    API.get.mockRejectedValueOnce(httpError(500, {}));
    await expect(getBirthdays()).rejects.toMatchObject({
      isNetworkError: false,
      status: 500,
    });
  });

  test("the error has a stack, which an object literal never did", async () => {
    API.get.mockRejectedValueOnce(httpError(500, {}));
    const error = await getBirthdays().catch((e) => e);
    expect(typeof error.stack).toBe("string");
    expect(error.stack.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// The success shape, and the multipart detail.
// ---------------------------------------------------------------------------
describe("successful calls", () => {
  test("getBirthdays unwraps the response body", async () => {
    API.get.mockResolvedValueOnce({ data: [{ _id: "1", name: "A" }] });
    await expect(getBirthdays()).resolves.toEqual({
      success: true,
      data: [{ _id: "1", name: "A" }],
    });
  });

  test("addBirthday sends FormData as multipart", async () => {
    API.post.mockResolvedValueOnce({ data: {} });
    const form = new FormData();
    form.set("name", "A");

    await addBirthday(form);

    expect(API.post).toHaveBeenCalledWith("/birthdays", form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  });

  test("addBirthday does not force multipart on a plain object", async () => {
    API.post.mockResolvedValueOnce({ data: {} });
    await addBirthday({ name: "A" });
    expect(API.post).toHaveBeenCalledWith("/birthdays", { name: "A" }, { headers: {} });
  });

  test("updateBirthday targets the right record", async () => {
    API.put.mockResolvedValueOnce({ data: {} });
    await updateBirthday("abc123", { name: "A" });
    expect(API.put).toHaveBeenCalledWith(
      "/birthdays/abc123",
      { name: "A" },
      { headers: {} }
    );
  });

  test("deleteBirthday targets the right record", async () => {
    API.delete.mockResolvedValueOnce({ data: {} });
    await deleteBirthday("abc123");
    expect(API.delete).toHaveBeenCalledWith("/birthdays/abc123");
  });
});
