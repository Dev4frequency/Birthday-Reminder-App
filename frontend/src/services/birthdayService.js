// services/birthdayService.js
import API from "./api.js";

/**
 * A real Error carrying what the caller needs in order to react.
 *
 * These used to throw an object literal — `throw { success: false, message }` —
 * which has no stack, is not an instanceof Error, and dropped the `fields` map
 * that a 400 carries. That map names which input was rejected and why, so
 * discarding it meant a form could only ever show one message at the top and
 * could never point at the field that caused it.
 */
const toError = (error, fallback) => {
  const data = error?.response?.data;
  const wrapped = new Error(data?.message || fallback);
  wrapped.status = error?.response?.status ?? null;
  wrapped.fields = data?.fields ?? null;
  // No response at all means the request never arrived — offline, DNS, server
  // down. Worth distinguishing, because "check your connection and try again"
  // is good advice for that and useless for a 400.
  wrapped.isNetworkError = !error?.response;
  return wrapped;
};

/**
 * Fetch all birthdays
 */
export const getBirthdays = async () => {
  try {
    const res = await API.get("/birthdays");
    return { success: true, data: res.data };
  } catch (error) {
    throw toError(error, "Couldn't load your birthdays.");
  }
};

/**
 * Add a new birthday
 * @param {FormData|Object} formData - If including an image, use FormData
 */
export const addBirthday = async (formData) => {
  try {
    const isFormData = formData instanceof FormData;
    const res = await API.post("/birthdays", formData, {
      headers: isFormData ? { "Content-Type": "multipart/form-data" } : {},
    });
    return { success: true, data: res.data };
  } catch (error) {
    throw toError(error, "Couldn't save that birthday.");
  }
};

/**
 * Update an existing birthday
 * @param {string} id - Birthday record ID
 * @param {FormData|Object} formData
 */
export const updateBirthday = async (id, formData) => {
  try {
    const isFormData = formData instanceof FormData;
    const res = await API.put(`/birthdays/${id}`, formData, {
      headers: isFormData ? { "Content-Type": "multipart/form-data" } : {},
    });
    return { success: true, data: res.data };
  } catch (error) {
    throw toError(error, "Couldn't update that birthday.");
  }
};

/**
 * Delete a birthday
 * @param {string} id - Birthday record ID
 */
export const deleteBirthday = async (id) => {
  try {
    const res = await API.delete(`/birthdays/${id}`);
    return { success: true, data: res.data };
  } catch (error) {
    throw toError(error, "Couldn't delete that birthday.");
  }
};
