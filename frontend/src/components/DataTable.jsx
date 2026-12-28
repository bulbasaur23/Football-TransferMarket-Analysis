import { SIMILAR } from "../text.js";
import More from "./More.jsx";

/** The numbers of a chart, in a table that can be opened. The first cell of each row is its name. */
export default function DataTable({ id, title = SIMILAR.showTable, about, head, rows }) {
  return (
    <More id={id} title={title}>
      {about && <p>{about}</p>}
      <table>
        {head && <thead><tr>{head.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>}
        <tbody>
          {rows.map(([name, ...cells]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {cells.map((cell, index) => <td key={index}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </More>
  );
}
