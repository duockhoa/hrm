import { isAxiosError } from "axios";

const messages = {
  login: "Bạn đã thử đăng nhập quá nhiều lần.",
  send: "Bạn đã yêu cầu gửi mã OTP quá nhiều lần.",
  verify: "Bạn đã thử xác thực mã OTP quá nhiều lần.",
};

export function authLimitMessage(error: unknown, action: keyof typeof messages) {
  if (!isAxiosError(error) || error.response?.status !== 429) return null;

  const seconds = Number(error.response.headers?.["retry-after"]);
  if (!Number.isSafeInteger(seconds) || seconds <= 0) {
    return messages[action] + " Vui lòng thử lại sau.";
  }

  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  const delay = [
    minutes && minutes + " phút",
    remaining && remaining + " giây",
  ]
    .filter(Boolean)
    .join(" ");
  return messages[action] + " Vui lòng thử lại sau " + delay + ".";
}
