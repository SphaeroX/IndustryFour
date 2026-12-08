/** Suffix of the internal mail domain of a simulation tenant. No real mail leaves the system. */
export const SIMULATION_MAIL_SUFFIX = '.sim';

/** One DNS label: lower case letters, digits and inner hyphens, at most 63 characters. */
export const MAIL_DOMAIN_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Login name: lower case letters and digits, separated by single dots or hyphens. */
export const LOGIN_NAME_PATTERN = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
export const LOGIN_NAME_MAX_LENGTH = 64;

export function internalMailDomain(label: string): string {
  return `${label}${SIMULATION_MAIL_SUFFIX}`;
}

export function loginEmailFor(loginName: string, mailDomainLabel: string): string {
  return `${loginName}@${internalMailDomain(mailDomainLabel)}`;
}
