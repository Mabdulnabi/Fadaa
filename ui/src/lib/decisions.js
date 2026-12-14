/* The decision log's rules live with the window that is the main place they are used
 * (nova-next/pages/research/decisions.js), and the island panel reads the same file. One copy:
 * a record sealed by one of them has to verify in the other, and two copies of a hash rule is
 * two hash rules waiting to disagree. */
export * from '../../../nova-next/pages/research/decisions.js';
