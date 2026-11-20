import axios from 'axios';

let openDialog = null;
let queue = Promise.resolve();

export const registerKpiOverrideHost = (open) => {
  openDialog = open;
  return () => { openDialog = null; };
};

const askOverride = (info) => {
  queue = queue.then(() => (openDialog ? openDialog(info) : false));
  return queue;
};

/** Same call as axios.post for /esg-questionnaire/response, plus the "overwrite ESG KPI data?" confirmation. */
export async function postQuestionResponse(url, payload, config) {
  try {
    return await axios.post(url, payload, config);
  } catch (error) {
    const body = error.response?.data;
    if (error.response?.status !== 409 || body?.error_code !== 'KPI_OVERRIDE_REQUIRED') throw error;
    if (await askOverride(body)) return axios.post(url, { ...payload, confirm_override: true }, config);
    const cancelled = new Error('Overwrite cancelled');
    cancelled.response = { data: { message: 'Not saved. The ESG KPI value was kept.', detail: 'Not saved. The ESG KPI value was kept.' } };
    throw cancelled;
  }
}
