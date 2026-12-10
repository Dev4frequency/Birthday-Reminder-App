import { toast } from "react-toastify";

export const handleSuccess = (msg) => {
  toast.success(msg, { position: "bottom-right" });
};

export const handleError = (msg) => {
  toast.error(msg, { position: "top-right" });
};

// For when the action succeeded but something optional didn't — e.g. a birthday
// saved without the photo that was attached to it.
export const handleWarning = (msg) => {
  toast.warn(msg, { position: "top-right", autoClose: 6000 });
};
