import { supabase } from "./supabaseClient";


export async function registerHostelStudent(formData) {
  const { data, error } = await supabase.auth.signUp({
    email: formData.email.trim().toLowerCase(),
    password: formData.password,
    options: {
      data: {
        registration_type: "hostelhub_student",
        name: formData.name.trim(),
        usn: formData.usn.trim().toUpperCase(),
        hostel: formData.hostel,
        room: formData.room,
        branch: formData.branch,
        year: formData.year,
        phone: formData.phone,
        dob: formData.dob || "",
        address: formData.address || "",
        guardian: formData.guardian || "",
        gphone: formData.gphone || ""
      }
    }
  });

  if (error) {
    return {
      success: false,
      error: error.message
    };
  }

  if (!data.user) {
    return {
      success: false,
      error: "Registration could not be completed."
    };
  }

  // A pending student must not retain a logged-in session.
  if (data.session) {
    await supabase.auth.signOut({ scope: "local" });
  }

  return {
    success: true,
    error: null,
    user: data.user
  };
}


// Login with email + password
export async function loginWithEmail(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return {
      success: false,
      error: error.message,
      user: null,
    };
  }

  return {
    success: true,
    error: null,
    user: data.user,
  };
}

// Get the currently logged-in user
export async function getCurrentUser() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) {
    return null;
  }

  return user;
}

// Logout
export async function logout() {
  const { error } = await supabase.auth.signOut({
    scope: "local",
  });

  return {
    success: !error,
    error: error ? error.message : null,
  };
}


export async function getMyProfile(existingUser) {
  const user = existingUser || (
    await supabase.auth.getUser()
  ).data.user;

  if (!user) {
    return {
      success: false,
      user: null,
      profile: null,
      student: null,
      error: "Not logged in",
    };
  }

  const { data, error } = await supabase.rpc(
    "get_my_student_profile"
  );

  if (error) {
    return {
      success: false,
      user,
      profile: null,
      student: null,
      error: error.message,
    };
  }

  if (!data) {
    return {
      success: false,
      user,
      profile: null,
      student: null,
      error: "Student profile not found",
    };
  }

  const profile = data.profile || null;
  const student = data.student || null;
  const hostel = data.hostel || null;
  const room = data.room || null;

  if (!student) {
    return {
      success: false,
      user,
      profile,
      student: null,
      error: "Student record not found",
    };
  }

  const studentData = {
    ...student,

    hostel: hostel ? hostel.code : null,
    hostel_name: hostel ? hostel.name : null,

    room: room ? room.room_number : null,
    room_id: student.room_id || null,
    room_floor: room ? room.floor : null,
  };

  return {
    success: true,
    user,
    profile,
    student: studentData,
    error: null,
  };
}

export async function loginStudentWithEmail(email, password) {
  const result = await loginWithEmail(email, password);

  if (!result.success) {
    return result;
  }

  const profileResult = await getMyProfile(result.user);

  if (!profileResult.success) {
    await logout();

    return {
      success: false,
      error: profileResult.error,
      user: null,
      profile: null,
      student: null,
    };
  }

  return {
    success: true,
    error: null,
    user: profileResult.user,
    profile: profileResult.profile,
    student: profileResult.student,
  };
}


export async function getStudentEmailByUsn(usn) {
  const cleanUsn = String(usn || "").trim();

  if (!cleanUsn) {
    return {
      success: false,
      email: null,
      error: "USN is required",
    };
  }

  const { data, error } = await supabase.rpc(
    "get_student_login_info",
    {
      student_usn: cleanUsn,
    }
  );

  if (error) {
    return {
      success: false,
      email: null,
      error: error.message,
    };
  }

  if (!data || data.length === 0) {
    return {
      success: false,
      email: null,
      error: "Student not found",
    };
  }

  const student = data[0];

  if (student.status !== "approved") {
    return {
      success: false,
      email: null,
      error: "Student is not approved yet",
    };
  }

  if (!student.email) {
    return {
      success: false,
      email: null,
      error: "Student email is not configured",
    };
  }

  return {
    success: true,
    email: student.email,
    error: null,
  };
}

export async function loginStudentWithUsn(usn, password) {
  const start = performance.now();

  console.log("LOGIN: starting USN lookup");

  const lookup = await getStudentEmailByUsn(usn);

  console.log(
    "LOGIN: USN lookup took",
    Math.round(performance.now() - start),
    "ms"
  );

  if (!lookup.success) {
    return {
      success: false,
      error: lookup.error,
      user: null,
      profile: null,
      student: null,
    };
  }

  const authStart = performance.now();

  console.log("LOGIN: starting Supabase Auth");

  const result = await loginStudentWithEmail(
    lookup.email,
    password
  );

  console.log(
    "LOGIN: Auth + profile took",
    Math.round(performance.now() - authStart),
    "ms"
  );

  console.log(
    "LOGIN: total took",
    Math.round(performance.now() - start),
    "ms"
  );

  return result;
}


// Update logged-in student's profile
export async function updateMyProfile(updates) {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      success: false,
      error: userError ? userError.message : "Not logged in",
    };
  }

  if (!updates || !updates.id) {
    return {
      success: false,
      error: "Student record not found",
    };
  }

  const studentUpdates = {
    name: updates.name,
    phone: updates.phone,
    email: updates.email,
    address: updates.address,
    guardian_name: updates.guardian,
    guardian_phone: updates.gphone,
  };

  const { data: student, error: studentError } = await supabase
    .from("students")
    .update(studentUpdates)
    .eq("id", updates.id)
    .select("*")
    .single();

  if (studentError) {
    return {
      success: false,
      error: studentError.message,
    };
  }

  return {
    success: true,
    student,
    error: null,
  };
}

export async function getMyAttendance() {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      success: false,
      attendance: [],
      error: userError ? userError.message : "Not logged in",
    };
  }

  const { data, error } = await supabase.rpc(
    "get_my_attendance"
  );

  if (error) {
    return {
      success: false,
      attendance: [],
      error: error.message,
    };
  }

  const attendance = (data || []).map(function(row) {
    return {
      id: row.id,
      student_id: row.student_id,
      date: row.attendance_date,
      status: row.status,
      created_at: row.created_at,
    };
  });

  return {
    success: true,
    attendance: attendance,
    error: null,
  };
}

export async function markStudentAttendance(studentId, attendanceDate, status) {
console.log("ATTENDANCE AUTH CHECK");

const sessionResult = await supabase.auth.getSession();

const sessionUser =
  sessionResult.data &&
  sessionResult.data.session &&
  sessionResult.data.session.user;

console.log(
  "CURRENT SUPABASE USER ID:",
  sessionUser ? sessionUser.id : null
);

console.log(
  "CURRENT SUPABASE EMAIL:",
  sessionUser ? sessionUser.email : null
);
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      success: false,
      error: userError ? userError.message : "Not logged in",
    };
  }

  const { data, error } = await supabase.rpc(
    "mark_student_attendance",
    {
      student_id_input: studentId,
      attendance_date_input: attendanceDate,
      status_input: status,
    }
  );

  if (error) {
    return {
      success: false,
      error: error.message,
    };
  }

  return {
    success: true,
    data,
    error: null,
  };
}

export async function loginAdminWithEmail(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email,
    password: password,
  });

  if (error || !data.user) {
    return {
      success: false,
      error: error ? error.message : "Admin login failed",
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id,user_id,name,email,role,hostel,phone")
    .eq("user_id", data.user.id)
    .single();

  if (profileError || !profile) {
    await supabase.auth.signOut();

    return {
      success: false,
      error: profileError
        ? profileError.message
        : "Admin profile not found",
    };
  }

  if (profile.role !== "admin" && profile.role !== "super_admin") {
    await supabase.auth.signOut();

    return {
      success: false,
      error: "This account is not authorized as an admin.",
    };
  }

  return {
    success: true,
    user: data.user,
    profile: profile,
    error: null,
  };
}

export async function markRemainingStudentsAbsent(
  hostelCode,
  attendanceDate
) {
  const { data, error } = await supabase.rpc(
    "mark_remaining_students_absent",
    {
      hostel_code_input: hostelCode,
      attendance_date_input: attendanceDate,
    }
  );

  if (error) {
    return {
      success: false,
      data: null,
      error: error.message,
    };
  }

  return {
    success: true,
    data: data,
    error: null,
  };
}

export async function markAllStudentsAttendance(
  hostelCode,
  attendanceDate,
  status
) {
  const { data, error } = await supabase.rpc(
    "mark_all_students_attendance",
    {
      hostel_code_input: hostelCode,
      attendance_date_input: attendanceDate,
      status_input: status,
    }
  );

  if (error) {
    return {
      success: false,
      data: null,
      error: error.message,
    };
  }

  return {
    success: true,
    data: data,
    error: null,
  };
}

export async function getMyFees() {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      success: false,
      fees: [],
      error: userError ? userError.message : "Not logged in",
    };
  }

  const { data, error } = await supabase.rpc("get_my_fees");

  if (error) {
    return {
      success: false,
      fees: [],
      error: error.message,
    };
  }

  const fees = (data || []).map(function(row) {
    return {
      id: row.id,
      student_id: row.student_id,
      total_amount: row.total_amount,
      paid_amount: row.paid_amount,
      due_amount: row.due_amount,
      status: row.status,
      due_date: row.due_date,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  });

  return {
    success: true,
    fees: fees,
    error: null,
  };
}

// AdminStudents 
export async function getAdminStudents(hostelCode) {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      success: false,
      students: [],
      error: userError ? userError.message : "Not logged in",
    };
  }

  const { data, error } = await supabase.rpc("get_admin_students", {
    hostel_code_input: hostelCode,
  });

  if (error) {
    return {
      success: false,
      students: [],
      error: error.message,
    };
  }
console.log("ADMIN RPC HOSTEL:", hostelCode);
console.log("ADMIN RPC RAW DATA:", data);
console.log("ADMIN RPC ERROR:", error);
  const students = (data || []).map(function (row) {
    return {
      id: row.id,
      usn: row.usn,
      name: row.name,
      branch: row.branch,
      year: row.year,
      room: row.room,
      phone: row.phone,
      email: row.email,
      dob: row.date_of_birth,
      address: row.address,
      guardian: row.guardian_name,
      gphone: row.guardian_phone,
      joined: row.admission_date,
      status: row.status,
      hostel: row.hostel,
      fee: row.fee,
      feeAmount: row.fee_amount,
      feePaid: row.fee_paid,
      feeDue: row.fee_due,
      attendance: Array.isArray(row.attendance) ? row.attendance : [],
    };
  });

  return {
    success: true,
    students: students,
    error: null,
  };
}

// Admin Fee Management
export async function getAdminFeeStudents(hostelCode) {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      success: false,
      students: [],
      error: userError ? userError.message : "Not logged in",
    };
  }

  const { data, error } = await supabase.rpc(
    "get_admin_fee_students",
    {
      hostel_code_input: hostelCode,
    }
  );

  if (error) {
    return {
      success: false,
      students: [],
      error: error.message,
    };
  }

  const students = (data || []).map(function (row) {
    return {
      id: row.id,
      usn: row.usn,
      name: row.name,
      branch: row.branch,
      year: row.year,
      room: row.room,
      phone: row.phone,
      email: row.email,
      status: row.status,
      hostel: row.hostel,

      hostelFeeAmount: Number(row.hostel_amount) || 0,
      hostelFeePaid: Number(row.hostel_paid) || 0,
      hostelFeeDue: Math.max(
        0,
        (Number(row.hostel_amount) || 0) -
        (Number(row.hostel_paid) || 0)
      ),

      messFeeAmount: Number(row.mess_amount) || 0,
      messFeePaid: Number(row.mess_paid) || 0,
      messFeeDue: Math.max(
        0,
        (Number(row.mess_amount) || 0) -
        (Number(row.mess_paid) || 0)
      ),

      feeAmount: Number(row.fee_amount) || 0,
      feePaid: Number(row.fee_paid) || 0,
      feeDue: Number(row.fee_due) || 0,
      fee: row.fee,
    };
  });

  return {
    success: true,
    students: students,
    error: null,
  };
}

export async function adminUpdateStudent(student) {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      success: false,
      error: userError ? userError.message : "Not logged in",
    };
  }

  const { data, error } = await supabase.rpc(
    "admin_update_student",
    {
      student_id_input: student.id,
      name_input: student.name,
      usn_input: student.usn,
      phone_input: student.phone || "",
      branch_input: student.branch,
      year_input: student.year,
      room_number_input: student.room,
      guardian_name_input: student.guardian || "",
      guardian_phone_input: student.gphone || "",
      address_input: student.address || "",
      status_input: student.status,
    }
  );

  if (error) {
    return {
      success: false,
      error: error.message,
    };
  }

  return {
    success: true,
    data: data,
    error: null,
  };
}



// Secure Admin Fee Update
export async function adminUpdateFees(
  studentId,
  hostelAmount,
  hostelPaid,
  messAmount,
  messPaid
) {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      success: false,
      error: userError ? userError.message : "Not logged in",
    };
  }

  const { error } = await supabase.rpc("admin_update_fees", {
    p_student_id: studentId,
    p_hostel_amount: Number(hostelAmount),
    p_hostel_paid: Number(hostelPaid),
    p_mess_amount: Number(messAmount),
    p_mess_paid: Number(messPaid),
  });

  if (error) {
    return {
      success: false,
      error: error.message,
    };
  }

  return {
    success: true,
    error: null,
  };
}


export async function adminReviewStudent(studentId, status) {
  const { data, error } = await supabase.rpc(
    "admin_review_student",
    {
      student_id_input: studentId,
      status_input: status
    }
  );

  if (error) {
    return {
      success: false,
      error: error.message
    };
  }

  return {
    success: true,
    data,
    error: null
  };
}
