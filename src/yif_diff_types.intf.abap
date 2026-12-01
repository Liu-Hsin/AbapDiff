INTERFACE yif_diff_types PUBLIC.

  TYPES: BEGIN OF ty_version,
           objname  TYPE vrsd-objname,
           objtype  TYPE vrsd-objtype,
           versno   TYPE vrsd-versno,
           korrnum  TYPE vrsd-korrnum,
           author   TYPE vrsd-author,
           datum    TYPE vrsd-datum,
           zeit     TYPE vrsd-zeit,
         END OF ty_version.
  TYPES tt_version TYPE STANDARD TABLE OF ty_version WITH EMPTY KEY.

  TYPES: BEGIN OF ty_line,
           no   TYPE i,
           text TYPE string,
         END OF ty_line.
  TYPES tt_line TYPE STANDARD TABLE OF ty_line WITH EMPTY KEY.

  TYPES: BEGIN OF ty_file,
           name     TYPE string,
           versions TYPE tt_version,
           left     TYPE tt_line,
           right    TYPE tt_line,
         END OF ty_file.
  TYPES tt_file TYPE STANDARD TABLE OF ty_file WITH EMPTY KEY.

  TYPES: BEGIN OF ty_snapshot,
           prog     TYPE string,
           boundary TYPE string,
           files    TYPE tt_file,
         END OF ty_snapshot.

ENDINTERFACE.
